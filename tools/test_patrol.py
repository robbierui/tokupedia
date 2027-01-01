import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml

from tools import patrol


class PatrolTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        paths = patch.multiple(
            patrol, SOURCES=root / "sources.yaml", STATE=root / "state.json",
            CANDIDATES=root / "candidates.json",
            # 季節カレンダーはテストごとに空（実データの窗口期に左右されない）。
            CALENDAR=root / "events_calendar.yml",
        )
        paths.start()
        self.addCleanup(paths.stop)
        self.source = {
            "id": "shop", "name": "Shop", "url": "https://example.org/",
            "category": "points", "content_selector": "main",
        }
        patrol.SOURCES.write_text(yaml.safe_dump({"sources": [self.source]}))

    def check_page(self, status, page="", api_key=""):
        with patch.object(patrol, "fetch", return_value=(status, page)), \
                patch.dict(os.environ, GROQ_API_KEY=api_key):
            self.assertEqual(patrol.main(), 0)
        entry = json.loads(patrol.STATE.read_text())["shop"]
        return entry, json.loads(patrol.CANDIDATES.read_text())

    def test_noise_and_recovery(self):
        first, _ = self.check_page(200, "1人閲覧中<main>10%還元</main>")
        failed, _ = self.check_page(503)
        self.assertEqual(failed["status"], 503)
        missing, result = self.check_page(200, "<aside>広告</aside>")
        self.assertEqual(len(result["errors"]), 1)
        self.assertEqual(missing["consecutive_failures"], 2)
        self.assertEqual(missing["last_success_at"], first["checked_at"])
        self.assertEqual(missing["hash"], first["hash"])
        recovered, result = self.check_page(200, "2人閲覧中<main>10%還元</main>")
        self.assertEqual(result["changed"], 0)
        self.assertEqual(recovered["consecutive_failures"], 0)
        self.assertEqual(recovered["last_changed_at"], first["checked_at"])
        updated, result = self.check_page(200, "<main>20%還元</main>")
        self.assertEqual(updated["last_changed_at"], updated["checked_at"])
        self.assertEqual(result["candidates"][0]["deal_signals"], ["還元"])

    def test_first_success_after_failure(self):
        failed, _ = self.check_page(0)
        self.assertIsNone(failed["last_success_at"])
        _, result = self.check_page(200, "<main>クーポン</main>")
        self.assertTrue(result["candidates"][0]["first_seen"])

    def test_legacy_state(self):
        legacy = {"hash": patrol.text_hash("広告 特典"), "checked_at": "2026-12-31"}
        patrol.STATE.write_text(json.dumps({"shop": legacy}))
        failed, _ = self.check_page(500)
        self.assertEqual(failed["last_success_at"], legacy["checked_at"])
        migrated, result = self.check_page(200, "広告<main>特典</main>")
        self.assertEqual(result["changed"], 0)
        self.assertEqual(migrated["hash"], patrol.text_hash("特典"))

    def test_field_diff_and_evidence_after_failure(self):
        prefix = "案内" * 300
        _, first = self.check_page(200, f"<main>{prefix}10%還元 1月31日まで</main>")
        self.assertIn("前回値なし", patrol.pr_body(first, {}))
        self.check_page(503)
        failed, empty = self.check_page(503)
        self.assertIn("2 回連続失敗", patrol.pr_body(empty, {"shop": failed}))
        text = f"{prefix}20%還元 1月31日まで"
        _, result = self.check_page(200, f"<main>{text}</main>")
        candidate = result["candidates"][0]
        self.assertEqual(candidate["field_diff"], [
            {"field": "割合", "old": ["10%"], "new": ["20%"]},
        ])
        self.assertIn(candidate["quote"], text)
        self.assertIn("20%還元", candidate["quote"])
        body = patrol.pr_body(result, {})
        self.assertIn(self.source["url"], body)
        self.assertIn(candidate["quote"], body)
        self.assertIn("` 10% ` → ` 20% `", body)
        self.assertNotIn("deal_signals", body)

    def test_classification_reordering_and_temporary_failure(self):
        one = {"title_ja": "特典A", "value_hint_jpy": 500, "grade_hint": "A"}
        two = {"title_ja": "特典B", "grade_hint": "B"}
        with patch.object(patrol, "groq_classify", side_effect=[
            {"items": [one, two]}, None,
            {"items": [two, {**one, "value_hint_jpy": 800}]},
        ]):
            self.check_page(200, "<main>特典A 特典B</main>", "test")
            _, skipped = self.check_page(200, "<main>特典A 特典B 更新</main>", "test")
            _, result = self.check_page(200, "<main>特典B 特典A 更新</main>", "test")
        self.assertNotIn("value_hint_jpy", patrol.pr_body(skipped, {}))
        self.assertEqual(result["candidates"][0]["field_diff"], [
            {"field": "特典A / value_hint_jpy", "old": 500, "new": 800},
        ])

    def test_legacy_baseline_and_exclusion(self):
        legacy = {"hash": patrol.text_hash("500円"), "checked_at": "2026-12-31"}
        patrol.STATE.write_text(json.dumps({"shop": legacy}))
        _, unchanged = self.check_page(200, "<main>500円</main>")
        self.assertEqual(unchanged["changed"], 0)
        with patch.object(patrol, "groq_classify") as classify:
            _, result = self.check_page(200, "<main>法人限定 800円</main>", "test")
            classify.assert_not_called()
        body = patrol.pr_body(result, {})
        self.assertIn("除外シグナル: 法人限定", body)
        self.assertIn("` 500円 ` → ` 800円 `", body)

    def test_truncated_classification_is_not_an_empty_result(self):
        with patch("urllib.request.urlopen") as request:
            response = request.return_value.__enter__.return_value
            for content, expected in [('[{"title_ja":"特典"', None), ("[]", {"items": []})]:
                response.read.return_value = json.dumps({
                    "choices": [{"message": {"content": content}}],
                }).encode()
                self.assertEqual(patrol.groq_classify("test", self.source, "特典"), expected)

    def test_yen_prefix(self):
        text = patrol.extract_text("￥1<span>万</span> ￥1千まで ￥600 千冊以上")
        self.assertEqual(patrol.page_fields(text, [], [])["金額・ポイント"], ["￥1 万", "￥1千", "￥600"])
        self.check_page(200, "<main>月額￥600<span>千冊以上</span> 特典￥1千円</main>")
        _, result = self.check_page(200, "<main>月額¥1,200 特典￥1万円</main>")
        self.assertEqual(result["candidates"][0]["field_diff"], [
            {"field": "金額・ポイント", "old": ["￥600", "￥1千円"], "new": ["¥1,200", "￥1万円"]},
        ])

    def test_quote_uses_complete_amount(self):
        prefix = "別案件12,000ポイント" + "案内" * 120
        self.check_page(200, f"<main>{prefix}対象1,000ポイント</main>")
        _, result = self.check_page(200, f"<main>{prefix}対象2,000ポイント</main>")
        self.assertIn("対象2,000ポイント", result["candidates"][0]["quote"])

    def test_outbound_links_filters_noise(self):
        page = (
            '<main><a href="/campaign/a/">特典A</a>'
            '<a href="/campaign/a/?utm_source=top#entry">特典A</a>'
            '<a href="https://twitter.com/intent/tweet">共有</a>'
            '<a href="/campaign/b/guide.pdf">申込書</a>'
            '<a href="#top">上へ</a>'
            '<a href="mailto:info@example.org">メール</a>'
            '<a href="/campaign/">一覧の絞り込み</a></main>'
            '<nav><a href="/campaign/menu/">メニュー</a></nav>'
        )
        self.assertEqual(patrol.outbound_links(page, "https://example.org/campaign/"), [
            {"url": "https://example.org/campaign/a/", "text": "特典A"},
        ])

    def test_outbound_links_follow_content_selector(self):
        page = '<main><a href="/in/">内</a></main><aside><a href="/out/">外</a></aside>'
        self.assertEqual(
            [link["url"] for link in patrol.outbound_links(page, "https://example.org/", "main")],
            ["https://example.org/in/"],
        )

    def test_new_link_is_detected_without_text_change(self):
        page = '<main>10%還元 <a href="/campaign/a/"><img alt="特典A"></a></main>'
        first, initial = self.check_page(200, page)
        # 初回は基準の取得だけ行い、既存リンクを新規として並べない。
        self.assertEqual(initial["candidates"][0]["new_links"], [])
        self.assertEqual(first["links"], ["https://example.org/campaign/a/"])
        # 画像だけのリンクは本文を変えずに増える（href の差分でしか拾えない）。
        updated, result = self.check_page(
            200, page.replace("</main>", '<a href="/campaign/b/"><img alt="特典B"></a></main>'))
        self.assertEqual(result["changed"], 1)
        self.assertEqual(updated["hash"], first["hash"])
        self.assertEqual(updated["review_fields"], first["review_fields"])
        candidate = result["candidates"][0]
        self.assertEqual(candidate["field_diff"], [])
        self.assertEqual(candidate["new_links"], [
            {"url": "https://example.org/campaign/b/", "text": ""},
        ])
        body = patrol.pr_body(result, {})
        self.assertIn("新規リンク: <https://example.org/campaign/b/>", body)
        self.assertIn("リンク追加のみ", body)
        self.assertIn("特設ページの候補", body)

    def test_new_link_anchor_text_is_evidence(self):
        self.check_page(200, '<main>10%還元</main>')
        _, result = self.check_page(
            200, '<main>10%還元 <a href="/campaign/b/">新春キャンペーン特設</a></main>')
        candidate = result["candidates"][0]
        self.assertEqual(candidate["new_links"], [
            {"url": "https://example.org/campaign/b/", "text": "新春キャンペーン特設"},
        ])
        body = patrol.pr_body(result, {})
        self.assertIn("新規リンク: <https://example.org/campaign/b/> ` 新春キャンペーン特設 `", body)

    def test_removed_links_only_update_state(self):
        self.check_page(200, '<main>10%還元 <a href="/campaign/a/"></a><a href="/campaign/b/"></a></main>')
        removed, result = self.check_page(200, '<main>10%還元 <a href="/campaign/a/"></a></main>')
        self.assertEqual(result["changed"], 0)
        self.assertEqual(removed["links"], ["https://example.org/campaign/a/"])

    def test_legacy_state_establishes_link_baseline(self):
        legacy = {"hash": patrol.text_hash("特典"), "checked_at": "2026-12-31"}
        patrol.STATE.write_text(json.dumps({"shop": legacy}))
        migrated, result = self.check_page(200, '<main>特典 <a href="/campaign/a/"></a></main>')
        self.assertEqual(result["changed"], 0)
        self.assertEqual(migrated["links"], ["https://example.org/campaign/a/"])

    def test_change_without_deal_signals_is_suppressed(self):
        self.check_page(200, "<main>10%還元キャンペーン</main>")
        _, result = self.check_page(200, "<main>会社概要を更新しました</main>")
        self.assertEqual(result["changed"], 0)
        # シグナルが戻れば通常どおり候補になる
        _, result = self.check_page(200, "<main>新春クーポン配布中</main>")
        self.assertEqual(result["changed"], 1)
