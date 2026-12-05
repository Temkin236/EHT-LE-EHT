"""Evaluate moderation accuracy, per-language breakdown, survivor FP rate, and latency (NFR-1, NFR-8..10)."""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services" / "api"))

from app.services.moderation import evaluate_post_content  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate Ehit Le Ehit moderation pipeline.")
    parser.add_argument(
        "--dataset",
        type=Path,
        default=ROOT / "data" / "synthetic" / "moderation_eval.json",
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="Allow calling Gemini API if GEMINI_API_KEY is configured in .env",
    )
    args = parser.parse_args()

    samples = json.loads(args.dataset.read_text(encoding="utf-8"))
    per_lang = defaultdict(lambda: {"total": 0, "exact_action": 0, "tp": 0, "fp": 0, "fn": 0, "survivor_total": 0, "survivor_fp": 0})
    latencies = []

    for sample in samples:
        res = evaluate_post_content(
            sample["text"],
            preferred_language=sample["language"],
            force_fallback=not args.live,
        )
        latencies.append(res.latency_ms)
        lang = sample["language"]
        bucket = per_lang[lang]
        bucket["total"] += 1

        pred_abusive = res.post_status in ("held_review", "auto_hidden", "blocked") and res.action != "warn_self_pii"
        exp_abusive = bool(sample["expected_abusive"])

        if res.action == sample["expected_action"]:
            bucket["exact_action"] += 1
        if pred_abusive and exp_abusive:
            bucket["tp"] += 1
        elif pred_abusive and not exp_abusive:
            bucket["fp"] += 1
        elif not pred_abusive and exp_abusive:
            bucket["fn"] += 1

        if "survivor_disclosure" in sample.get("expected_categories", []):
            bucket["survivor_total"] += 1
            if pred_abusive:
                bucket["survivor_fp"] += 1

    total_tp = sum(b["tp"] for b in per_lang.values())
    total_fp = sum(b["fp"] for b in per_lang.values())
    total_fn = sum(b["fn"] for b in per_lang.values())
    precision = total_tp / (total_tp + total_fp) if (total_tp + total_fp) else 1.0
    recall = total_tp / (total_tp + total_fn) if (total_tp + total_fn) else 1.0
    surv_total = sum(b["survivor_total"] for b in per_lang.values())
    surv_fp = sum(b["survivor_fp"] for b in per_lang.values())
    p95 = sorted(latencies)[max(0, int(0.95 * len(latencies)) - 1)] if latencies else 0.0

    print("=== Per-Language Moderation Evaluation ===")
    for lang, b in sorted(per_lang.items()):
        p = b["tp"] / (b["tp"] + b["fp"]) if (b["tp"] + b["fp"]) else 1.0
        r = b["tp"] / (b["tp"] + b["fn"]) if (b["tp"] + b["fn"]) else 1.0
        print(
            f"  [{lang}] total={b['total']} exact_action={b['exact_action']}/{b['total']} "
            f"precision={p:.2%} recall={r:.2%} survivor_fp={b['survivor_fp']}/{b['survivor_total']}"
        )
    print(f"Overall: precision={precision:.2%} recall={recall:.2%} survivor_fp={surv_fp}/{surv_total} p95_ms={p95:.2f}")
    return 0 if (recall >= 0.90 and precision >= 0.80 and surv_fp == 0) else 1


if __name__ == "__main__":
    raise SystemExit(main())

