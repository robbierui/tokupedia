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
        )
        paths.start()
        self.addCleanup(paths.stop)
        self.source = {
            "id": "shop", "name": "Shop", "url": "https://example.org/",
            "category": "points", "content_selector": "main",
        }
        patrol.SOURCES.write_text(yaml.safe_dump({"sources": [self.source]}))

    def check_page(self, status, page=""):
        with patch.object(patrol, "fetch", return_value=(status, page)), \
                patch.dict(os.environ, GROQ_API_KEY=""):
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
