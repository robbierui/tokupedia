#!/usr/bin/env python3
"""CI gate: substantive deal/guide edits must refresh verified_at.

Compares the working tree against a base checkout (--base-dir). If a
substantive field changed but verified_at did not move (and is not
today JST, which covers same-day re-verification), fail. New files are
exempt. This keeps "確認日" honest: nobody edits amounts/deadlines/
eligibility without re-checking the official source.
"""
import argparse
import datetime
import pathlib
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
JST = datetime.timezone(datetime.timedelta(hours=9))

SUBSTANTIVE = {
    "title_ja", "summary_ja", "merchant", "grade", "value_min_jpy",
    "value_max_jpy", "required_spend_jpy", "certainty", "start_at",
    "end_at", "deadlines", "region", "eligibility",
    "eligibility_structured", "steps", "risk_notes", "source_urls",
    "category",
}


def load(path: pathlib.Path):
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".md":
        if not text.startswith("---\n"):
            return None, ""
        fm, sep, body = text[4:].partition("\n---\n")
        if not sep:
            return None, ""
        return yaml.safe_load(fm), body
    return yaml.safe_load(text), ""


def norm(v):
    if isinstance(v, (datetime.date, datetime.datetime)):
        return v.isoformat()
    if isinstance(v, dict):
        return {k: norm(x) for k, x in v.items()}
    if isinstance(v, list):
        return [norm(x) for x in v]
    return v


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-dir", required=True, help="checkout of the base revision")
    args = ap.parse_args()
    base = pathlib.Path(args.base_dir)
    today = datetime.datetime.now(JST).date().isoformat()
    errors = []
    checked = 0
    for rel_dir, pattern in (("data/deals", "*.yaml"), ("content/guides", "*.md")):
        for path in sorted((ROOT / rel_dir).glob(pattern)):
            base_path = base / rel_dir / path.name
            if not base_path.exists():
                continue  # new file: verified_at rules live in validate.py
            old, old_body = load(base_path)
            new, new_body = load(path)
            if not isinstance(old, dict) or not isinstance(new, dict):
                continue
            checked += 1
            changed = [f for f in SUBSTANTIVE if norm(old.get(f)) != norm(new.get(f))]
            if old_body != new_body:
                changed.append("body")
            if not changed:
                continue
            old_v = norm(old.get("verified_at"))
            new_v = norm(new.get("verified_at"))
            if new_v == old_v and new_v != today:
                errors.append(
                    f"{path.name}: substantive change ({', '.join(sorted(changed))}) "
                    f"without updating verified_at (still {new_v}); "
                    "re-check the official source and bump verified_at")
    for e in errors:
        print(f"ERROR: {e}")
    if errors:
        print(f"FAILED: {len(errors)} file(s) need verified_at refresh")
        return 1
    print(f"OK: substantive-change gate passed ({checked} existing files compared)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
