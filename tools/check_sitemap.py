"""npm run build の後に python3 tools/check_sitemap.py で掲載対象を検証する。"""

import json
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree

DIST = Path(__file__).resolve().parents[1] / "apps/web/dist"
NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}


def main(dist: Path = DIST):
    data = json.loads((dist / "api/deals.json").read_text(encoding="utf-8"))
    generated_at = datetime.fromisoformat(data["generated_at"])
    guides = json.loads((dist / "api/guides.json").read_text(encoding="utf-8"))["guides"]
    expected = {"/", "/deals/", "/guides/", "/calendar/", "/mcp/", "/changelog/", "/privacy/", "/glossary/", "/about/"}
    # archived や needs_review では effective_status に期限切れが現れない。
    for deal in data["deals"]:
        end_at = deal.get("end_at")
        if not end_at or datetime.fromisoformat(end_at) >= generated_at:
            expected.add(deal["url"])
    expected.update(g["url"] for g in guides if g.get("noindex") is not True)

    sitemap = ElementTree.parse(dist / "sitemap.xml")
    paths = [urlsplit(loc.text).path for loc in sitemap.findall("sm:url/sm:loc", NS)]
    actual = set(paths)
    if len(paths) != len(actual):
        raise SystemExit("サイトマップに重複したパスがあります")
    # extra は期限切れ deal・noindex guide・未登録の固定ページのいずれか。
    extra = sorted(actual - expected)
    missing = sorted(expected - actual)
    if extra or missing:
        raise SystemExit(f"掲載対象外: {extra}\n掲載漏れ: {missing}")
    print(f"sitemap.xml: {len(paths)} 件の掲載対象が一致しました")


if __name__ == "__main__":
    main()
