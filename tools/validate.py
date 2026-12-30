#!/usr/bin/env python3
"""Validate deal YAML files against the core schema (stdlib only, simple checks)."""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
CATEGORIES = {"points","money","telecom-infra","shopping-food","travel-leisure",
              "government","car","housing","subscription","parenting-education","pet"}
REQUIRED = ["id","type","title_ja","summary_ja","category","merchant","grade",
            "region","status","verified_at","source_urls"]

def main() -> int:
    errors = []
    for f in sorted((ROOT/"data/deals").glob("*.yaml")):
        text = f.read_text(encoding="utf-8")
        for key in REQUIRED:
            if not re.search(rf"^{key}:", text, re.M):
                errors.append(f"{f.name}: missing {key}")
        m = re.search(r"^category:\s*(\S+)", text, re.M)
        if m and m.group(1) not in CATEGORIES:
            errors.append(f"{f.name}: unknown category {m.group(1)}")
        m = re.search(r"^grade:\s*(\S+)", text, re.M)
        if m and m.group(1) not in {"S","A","B","C"}:
            errors.append(f"{f.name}: invalid grade {m.group(1)}")
    guides = sorted((ROOT/"content/guides").glob("*.md"))
    for f in guides:
        if not f.read_text(encoding="utf-8").startswith("---"):
            errors.append(f"{f.name}: missing frontmatter")
    if errors:
        print("\n".join(errors)); return 1
    deals = len(list((ROOT/"data/deals").glob("*.yaml")))
    print(f"OK: {deals} deals, {len(guides)} guides")
    return 0

if __name__ == "__main__":
    sys.exit(main())
