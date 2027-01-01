"""npm run build の後に python3 tools/check_sitemap.py で掲載対象を検証する。"""

import json
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree

DIST = Path(__file__).resolve().parents[1] / "apps/web/dist"
NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}


def main():
    deals = json.loads((DIST / "api/deals.json").read_text(encoding="utf-8"))["deals"]
    guides = json.loads((DIST / "api/guides.json").read_text(encoding="utf-8"))["guides"]
    expected = {"/", "/deals/", "/guides/", "/calendar/", "/mcp/", "/privacy/"}
    expected.update(d["url"] for d in deals if d["effective_status"] != "expired")
    expected.update(g["url"] for g in guides if g.get("noindex") is not True)

    sitemap = ElementTree.parse(DIST / "sitemap.xml")
    paths = [urlsplit(loc.text).path for loc in sitemap.findall("sm:url/sm:loc", NS)]
    actual = set(paths)
    if actual != expected:
        raise SystemExit(
            f"掲載対象外: {sorted(actual - expected)}\n掲載漏れ: {sorted(expected - actual)}"
        )
    if len(paths) != len(actual):
        raise SystemExit("サイトマップに重複したパスがあります")
    print(f"sitemap.xml: {len(paths)} 件の掲載対象が一致しました")


if __name__ == "__main__":
    main()
