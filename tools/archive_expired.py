#!/usr/bin/env python3
"""Archive deals whose end_at passed more than 7 days ago.

Flips top-level `status: active` -> `archived` and bumps updated_at,
preserving the rest of the YAML byte-for-byte. Prints changed files;
exit 0 always (no-op is fine). Run daily by archive-expired.yml.
Expired display is derived from end_at regardless; this is data hygiene
so long-dead deals leave the active set explicitly.
"""
import datetime
import pathlib
import re
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
JST = datetime.timezone(datetime.timedelta(hours=9))
GRACE_DAYS = 7


def main() -> int:
    now = datetime.datetime.now(JST)
    cutoff = now - datetime.timedelta(days=GRACE_DAYS)
    changed = []
    for path in sorted((ROOT / "data/deals").glob("*.yaml")):
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or data.get("status") != "active":
            continue
        end = data.get("end_at")
        if isinstance(end, str):
            try:
                end = datetime.datetime.fromisoformat(end)
            except ValueError:
                continue
        if not isinstance(end, datetime.datetime) or end >= cutoff:
            continue
        text = path.read_text(encoding="utf-8")
        text, n1 = re.subn(r"(?m)^status: active\s*$", "status: archived", text, count=1)
        stamp = now.strftime("%Y-%m-%dT%H:%M:%S+09:00")
        text, n2 = re.subn(r'(?m)^updated_at:.*$', f'updated_at: "{stamp}"', text, count=1)
        if n1 == 1 and n2 == 1:
            path.write_text(text, encoding="utf-8")
            changed.append(path.name)
    for name in changed:
        print(f"archived: {name}")
    print(f"OK: {len(changed)} deal(s) archived (end_at older than {GRACE_DAYS} days)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
