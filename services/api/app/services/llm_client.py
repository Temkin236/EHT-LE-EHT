"""Shared structured-output LLM client with multi-key Gemini + Groq failover (SD-3, PR-4)."""

from __future__ import annotations

import json
import logging
from threading import Lock
from typing import Any, List, Literal, Optional, Tuple, Type, TypeVar

import httpx
from google import genai
from google.genai import types
from pydantic import BaseModel

from app.core.config import get_settings

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)

_GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
_lock = Lock()
_gemini_start_idx = 0
_groq_start_idx = 0


def reset_failover_state() -> None:
    """Reset sticky key indices (used by isolated unit tests)."""
    global _gemini_start_idx, _groq_start_idx
    with _lock:
        _gemini_start_idx = 0
        _groq_start_idx = 0


def _ordered_indices(count: int, start: int) -> List[int]:
    if count <= 0:
        return []
    offset = start % count
    return [(offset + i) % count for i in range(count)]


def _build_gemini_client(gemini_client_cls: Any, api_key: str, timeout_seconds: float) -> Any:
    http_options = types.HttpOptions(
        timeout=max(10_000, int(timeout_seconds * 1000)),
        retry_options=types.HttpRetryOptions(attempts=1),
    )
    try:
        return gemini_client_cls(api_key=api_key, http_options=http_options)
    except TypeError:
        return gemini_client_cls(api_key=api_key)


def _call_gemini_with_failover(
    *,
    schema_model: Type[T],
    system_instruction: str,
    user_prompt: str,
    max_output_tokens: int,
    temperature: float,
    safety_settings: Optional[List[types.SafetySetting]],
    gemini_client_cls: Any,
) -> Tuple[T, str]:
    global _gemini_start_idx
    settings = get_settings()
    keys = settings.gemini_key_list
    model_name = settings.effective_gemini_model

    with _lock:
        order = _ordered_indices(len(keys), _gemini_start_idx)

    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        response_mime_type="application/json",
        response_schema=schema_model,
        max_output_tokens=max_output_tokens,
        temperature=temperature,
        safety_settings=safety_settings,
    )

    last_exc: Exception = RuntimeError("No Gemini API keys configured.")
    for idx in order:
        key = keys[idx]
        try:
            client = _build_gemini_client(gemini_client_cls, key, settings.gemini_timeout_seconds)
            response = client.models.generate_content(
                model=model_name,
                contents=user_prompt,
                config=config,
            )
            text = (getattr(response, "text", None) or "").strip()
            if not text:
                raise RuntimeError("Gemini returned empty output.")
            parsed = schema_model.model_validate_json(text)
            with _lock:
                _gemini_start_idx = idx
            return parsed, model_name
        except Exception as exc:
            last_exc = exc
            logger.warning("Gemini key #%d failed (%s); trying next key.", idx + 1, type(exc).__name__)
    raise last_exc


def _call_groq_with_failover(
    *,
    schema_model: Type[T],
    system_instruction: str,
    user_prompt: str,
    max_output_tokens: int,
    temperature: float,
) -> Tuple[T, str]:
    global _groq_start_idx
    settings = get_settings()
    keys = settings.groq_key_list
    model_name = settings.groq_model

    with _lock:
        order = _ordered_indices(len(keys), _groq_start_idx)

    schema_json = json.dumps(schema_model.model_json_schema(), ensure_ascii=False)
    groq_system = (
        f"{system_instruction}\n\n"
        "Respond ONLY with a valid JSON object matching this exact JSON Schema:\n"
        f"{schema_json}"
    )

    last_exc: Exception = RuntimeError("No Groq API keys configured.")
    for idx in order:
        key = keys[idx]
        try:
            resp = httpx.post(
                _GROQ_CHAT_URL,
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                json={
                    "model": model_name,
                    "messages": [
                        {"role": "system", "content": groq_system},
                        {"role": "user", "content": user_prompt},
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": temperature,
                    "max_tokens": max(max_output_tokens, 1024),
                },
                timeout=settings.groq_timeout_seconds,
            )
            resp.raise_for_status()
            data = resp.json()
            content = (data["choices"][0]["message"].get("content") or "").strip()
            if not content:
                raise RuntimeError("Groq returned empty output.")
            parsed = schema_model.model_validate_json(content)
            with _lock:
                _groq_start_idx = idx
            return parsed, f"groq:{model_name}"
        except Exception as exc:
            last_exc = exc
            logger.warning("Groq key #%d failed (%s); trying next key.", idx + 1, type(exc).__name__)
    raise last_exc


def generate_structured_json(
    *,
    schema_model: Type[T],
    system_instruction: str,
    user_prompt: str,
    max_output_tokens: int = 512,
    temperature: float = 0.1,
    safety_settings: Optional[List[types.SafetySetting]] = None,
    gemini_client_cls: Any = genai.Client,
    provider_order: Literal["gemini_first", "groq_first"] = "gemini_first",
) -> Tuple[T, str]:
    """Call configured LLM providers in requested order with multi-key failover."""
    settings = get_settings()
    last_exc: Exception = RuntimeError("No LLM API keys configured.")

    def _try_gemini() -> Tuple[T, str]:
        return _call_gemini_with_failover(
            schema_model=schema_model,
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            max_output_tokens=max_output_tokens,
            temperature=temperature,
            safety_settings=safety_settings,
            gemini_client_cls=gemini_client_cls,
        )

    def _try_groq() -> Tuple[T, str]:
        return _call_groq_with_failover(
            schema_model=schema_model,
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            max_output_tokens=max_output_tokens,
            temperature=temperature,
        )

    steps = []
    if provider_order == "groq_first":
        if settings.groq_key_list:
            steps.append(_try_groq)
        if settings.gemini_key_list:
            steps.append(_try_gemini)
    else:
        if settings.gemini_key_list:
            steps.append(_try_gemini)
        if settings.groq_key_list:
            steps.append(_try_groq)

    for fn in steps:
        try:
            return fn()
        except Exception as exc:
            last_exc = exc

    raise last_exc
