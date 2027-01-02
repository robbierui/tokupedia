import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from tools.check_sitemap import main

JST = timezone(timedelta(hours=9))
NOW = datetime(2027, 1, 1, 12, 0, 0, tzinfo=JST)
STATIC_PATHS = ["/", "/deals/", "/guides/", "/calendar/", "/mcp/", "/changelog/", "/privacy/", "/glossary/", "/about/"]


class CheckSitemapTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dist = Path(temp.name)
        (self.dist / "api").mkdir()

    def build_dist(self, deals, guides, paths):
        """Write the build artifacts check_sitemap.py reads from apps/web/dist."""
        (self.dist / "api/deals.json").write_text(
            json.dumps({"generated_at": NOW.isoformat(), "deals": deals}, ensure_ascii=False),
            encoding="utf-8",
        )
        (self.dist / "api/guides.json").write_text(
            json.dumps({"guides": guides}, ensure_ascii=False), encoding="utf-8",
        )
        entries = "\n".join(
            f"  <url><loc>https://example.test{path}</loc></url>" for path in paths
        )
        (self.dist / "sitemap.xml").write_text(
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            f"{entries}\n</urlset>\n",
            encoding="utf-8",
        )

    def assert_rejected(self, fragment):
        with self.assertRaises(SystemExit) as raised:
            main(self.dist)
        self.assertIn(fragment, str(raised.exception))

    def test_publishable_pages_pass(self):
        self.build_dist(
            deals=[{"url": "/deals/live/", "end_at": (NOW + timedelta(days=1)).isoformat()}],
            guides=[{"url": "/guides/open/", "noindex": False}],
            paths=STATIC_PATHS + ["/deals/live/", "/guides/open/"],
        )
        main(self.dist)

    def test_expired_deal_in_sitemap_is_rejected(self):
        # 期限切れ deal は /api/deals.json に載らないため、サイトマップ側にだけ現れる。
        self.build_dist(deals=[], guides=[], paths=STATIC_PATHS + ["/deals/ended/"])
        self.assert_rejected("/deals/ended/")

    def test_deal_expired_between_builds_is_rejected(self):
        # キャッシュ済み API スナップショットがビルド中に期限切れになった場合も掲載対象外。
        self.build_dist(
            deals=[{"url": "/deals/ended/", "end_at": (NOW - timedelta(seconds=1)).isoformat()}],
            guides=[],
            paths=STATIC_PATHS + ["/deals/ended/"],
        )
        self.assert_rejected("/deals/ended/")

    def test_noindex_guide_in_sitemap_is_rejected(self):
        self.build_dist(
            deals=[],
            guides=[{"url": "/guides/draft/", "noindex": True}],
            paths=STATIC_PATHS + ["/guides/draft/"],
        )
        self.assert_rejected("/guides/draft/")

    def test_missing_page_is_rejected(self):
        self.build_dist(deals=[], guides=[{"url": "/guides/open/"}], paths=STATIC_PATHS)
        self.assert_rejected("/guides/open/")

    def test_duplicate_path_is_rejected(self):
        self.build_dist(deals=[], guides=[], paths=STATIC_PATHS + ["/deals/"])
        self.assert_rejected("重複")


if __name__ == "__main__":
    unittest.main()
