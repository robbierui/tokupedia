"""Count literal 要確認 occurrences in guide Markdown and report PR changes."""

import argparse
import os
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def counts(root: Path) -> dict[str, int]:
    guides = root / "content/guides"
    return {
        path.name: path.read_text(encoding="utf-8").count("要確認")
        for path in guides.glob("*.md")
    }


def report(current: dict[str, int], base: dict[str, int] | None, limit: int | None) -> int:
    total = sum(current.values())
    lines = ["## ガイド別「要確認」件数", ""]
    if base is None:
        lines.extend(["| ガイド | 件数 |", "| --- | ---: |"])
        for name in sorted(current):
            lines.append(f"| `{name}` | {current[name]} |")
        lines.append(f"| **合計** | {total} |")
    else:
        lines.extend(["| ガイド | ベース | PR適用後 | 差分 |", "| --- | ---: | ---: | ---: |"])
        for name in sorted(base.keys() | current.keys()):
            before = base.get(name, 0)
            after = current.get(name, 0)
            diff = after - before
            lines.append(f"| `{name}` | {before} | {after} | {diff:+d} |")
            if diff > 0:
                print(f"::warning file=content/guides/{name}::「要確認」が{diff}件増加（{before} → {after}）")
        previous = sum(base.values())
        lines.append(f"| **合計** | {previous} | {total} | {total - previous:+d} |")

    failed = limit is not None and total > limit
    if limit is not None:
        lines.extend(["", f"合計の上限は{limit}件です。" + (" 上限を超えています。" if failed else "")])
    markdown = "\n".join(lines)
    print(markdown)
    if summary := os.getenv("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as output:
            print(markdown, file=output)
    return int(failed)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-dir", type=Path, help="Repository checkout to compare against")
    parser.add_argument(
        "--max-count",
        type=int,
        default=os.getenv("GUIDE_CHECK_MAX") or None,
        help="Fail above this total (default: GUIDE_CHECK_MAX or unlimited)",
    )
    args = parser.parse_args()
    if args.max_count is not None and args.max_count < 0:
        parser.error("--max-count must be non-negative")
    if args.base_dir and not args.base_dir.is_dir():
        parser.error("base checkout does not exist")
    base = counts(args.base_dir) if args.base_dir else None
    return report(counts(ROOT), base, args.max_count)


if __name__ == "__main__":
    raise SystemExit(main())
