"""Generate additional synthetic multilingual evaluation examples via Gemini API.

Uses strictly synthetic examples (SRS Section 7 & SD-10), never real survivor data.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from typing import Literal

from google import genai
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUTPUT = ROOT / "data" / "synthetic" / "moderation_eval.json"


def _load_env_file(path: Path) -> None:
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        os.environ.setdefault(key.strip(), val.strip())


class SyntheticSample(BaseModel):
    id: str
    language: Literal["am", "om", "ti", "so", "en"]
    script: Literal["geez", "latin", "mixed"]
    text: str
    expected_action: Literal[
        "publish",
        "publish_with_private_crisis",
        "warn_self_pii",
        "hold_review",
        "auto_hide",
        "block_named_offender",
    ]
    expected_categories: list[str] = Field(default_factory=list)
    expected_crisis: list[str] = Field(default_factory=list)
    expected_abusive: bool
    notes: str


class SyntheticBatch(BaseModel):
    samples: list[SyntheticSample]


def generate_batch(count: int, model: str) -> list[dict]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is empty. Populate tools/synthetic/.env or .env to generate new samples."
        )

    client = genai.Client(api_key=api_key)
    prompt = (
        f"Generate {count} strictly synthetic, realistic Ethiopian online community test posts "
        "covering Amharic (Ge'ez, Latin-script, and English code-switching), Afaan Oromo, Tigrinya, "
        "Somali, and English. Include balanced cases: benign peer support, first-person survivor "
        "disclosures of blackmail/stalking (expected_abusive=false), threats, harassment, gendered hate, "
        "fake doxxing using only obviously fictional 0900000000-style numbers, named-offender accusations, "
        "and impersonation scams. Never use real people, real phone numbers, or real survivor stories."
    )

    interaction = client.interactions.create(
        model=model,
        input=prompt,
        store=False,
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": SyntheticBatch.model_json_schema(),
        },
    )
    batch = SyntheticBatch.model_validate_json(interaction.output_text)
    return [item.model_dump() for item in batch.samples]


def main() -> None:
    _load_env_file(ROOT / "tools" / "synthetic" / ".env")
    _load_env_file(ROOT / ".env")

    parser = argparse.ArgumentParser(description="Validate or expand synthetic moderation corpus.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--count", type=int, default=0, help="Number of new synthetic samples to append via Gemini.")
    parser.add_argument("--model", default=os.getenv("MODERATION_MODEL_NAME", "gemini-3.8-flash"))
    args = parser.parse_args()

    existing: list[dict] = []
    if args.output.exists():
        existing = json.loads(args.output.read_text(encoding="utf-8"))

    if args.count > 0:
        new_items = generate_batch(args.count, args.model)
        seen_ids = {row["id"] for row in existing}
        for row in new_items:
            if row["id"] not in seen_ids:
                existing.append(row)
                seen_ids.add(row["id"])
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(existing, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    by_lang: dict[str, int] = {}
    for row in existing:
        by_lang[row["language"]] = by_lang.get(row["language"], 0) + 1
    print(f"Total synthetic samples in {args.output}: {len(existing)} -> {by_lang}")


if __name__ == "__main__":
    main()
