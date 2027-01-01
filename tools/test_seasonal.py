import datetime
import pathlib
import tempfile
import unittest
from unittest.mock import patch

import yaml

from tools import patrol, seasonal, validate

JST = datetime.timezone(datetime.timedelta(hours=9))


def jst(*args) -> datetime.datetime:
    return datetime.datetime(*args, tzinfo=JST)


EVENT = {
    "id": "event-test-hatsuhin",
    "title_ja": "初売り",
    "summary_ja": "元日の初売り",
    "window": {"start": "2027-01-01", "end": "2027-01-03"},
    "lead_days": 2,
    "certainty": "certain",
    "categories": ["shopping-food"],
    "tags": ["割引"],
    "sources": ["rakuten-event"],
}


def draft(**overrides) -> dict:
    data = {
        "schema_version": 1,
        "id": "deal-test-draft",
        "type": "deal",
        "status": "draft",
        "event_id": "event-test-hatsuhin",
        "title_ja": "【予告・未確認】初売り",
        "summary_ja": "予告の下書き",
        "category": "shopping-food",
        "tags": ["割引"],
        "merchant": "テスト商店",
        "value_min_jpy": None,
        "value_max_jpy": None,
        "required_spend_jpy": None,
        "certainty": "estimated",
        "start_at": "2027-01-01T00:00:00+09:00",
        "end_at": "2027-01-03T23:59:59+09:00",
        "deadlines": [],
        "region": "全国",
        "eligibility": ["どなたでも"],
        "eligibility_structured": {
            "region_codes": ["JP"], "new_customer_only": False, "requires": [], "household": None,
        },
        "steps": ["公式サイトを確認する"],
        "source_urls": ["https://example.org/"],
        "verification_status": "pending",
        "created_at": "2027-01-01T00:00:00+09:00",
        "updated_at": "2027-01-01T00:00:00+09:00",
    }
    data.update(overrides)
    return data


class PhaseTest(unittest.TestCase):
    def test_phase_boundaries_include_the_end_date(self):
        self.assertEqual(seasonal.phase(EVENT, jst(2026, 12, 29, 23, 0)), "upcoming")
        self.assertEqual(seasonal.phase(EVENT, jst(2026, 12, 30, 0, 0)), "lead")
        self.assertEqual(seasonal.phase(EVENT, jst(2026, 12, 31, 23, 59)), "lead")
        self.assertEqual(seasonal.phase(EVENT, jst(2027, 1, 1, 0, 0)), "active")
        self.assertEqual(seasonal.phase(EVENT, jst(2027, 1, 3, 23, 59, 59)), "active")
        self.assertEqual(seasonal.phase(EVENT, jst(2027, 1, 4, 0, 0)), "ended")

    def test_unquoted_dates_from_yaml_are_accepted(self):
        parsed = yaml.safe_load("window: {start: 2027-01-01, end: 2027-01-03}")
        event = {**EVENT, "window": parsed["window"]}
        self.assertEqual(seasonal.phase(event, jst(2027, 1, 2)), "active")

    def test_promotion_only_while_active(self):
        events = [EVENT]
        self.assertEqual(seasonal.promoted_source_ids(events, jst(2026, 12, 30)), set())
        self.assertEqual(seasonal.promoted_source_ids(events, jst(2027, 1, 2)), {"rakuten-event"})
        self.assertEqual(seasonal.promoted_source_ids(events, jst(2027, 1, 4)), set())

    def test_effective_frequency_never_demotes(self):
        promoted = {"weekly-source"}
        self.assertEqual(seasonal.effective_frequency({"id": "weekly-source", "frequency": "weekly"},
                                                      promoted), "hot")
        self.assertEqual(seasonal.effective_frequency({"id": "other", "frequency": "weekly"},
                                                      promoted), "weekly")
        self.assertEqual(seasonal.effective_frequency({"id": "other"}, promoted), "daily")

    def test_missing_calendar_file_is_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            calendar = seasonal.load_calendar(pathlib.Path(tmp) / "events_calendar.yml")
        self.assertEqual(calendar["events"], [])


class PatrolTierTest(unittest.TestCase):
    def setUp(self):
        self.sources = [
            {"id": "hot-source", "frequency": "hot"},
            {"id": "daily-source", "frequency": "daily"},
            {"id": "weekly-source", "frequency": "weekly"},
        ]

    def ids(self, tier, promoted, now=jst(2027, 1, 1)):
        return [s["id"] for s in patrol.select_targets(self.sources, tier, now, promoted)]

    def test_hot_tier_contains_promoted_sources(self):
        self.assertEqual(self.ids("hot", set()), ["hot-source"])
        self.assertEqual(self.ids("hot", {"weekly-source"}),
                         ["hot-source", "weekly-source"])

    def test_daily_tier_skips_weekly_except_monday_and_promoted(self):
        wednesday = jst(2027, 1, 6)  # 水曜
        monday = jst(2027, 1, 4)
        self.assertEqual(self.ids("daily", set(), wednesday), ["hot-source", "daily-source"])
        self.assertEqual(self.ids("daily", set(), monday),
                         ["hot-source", "daily-source", "weekly-source"])
        self.assertEqual(self.ids("daily", {"weekly-source"}, wednesday),
                         ["hot-source", "daily-source", "weekly-source"])

    def test_force_all_ignores_tiers(self):
        targets = patrol.select_targets(self.sources, "hot", jst(2027, 1, 1), set(), force_all=True)
        self.assertEqual(len(targets), 3)


class PrBodyTest(unittest.TestCase):
    def test_pr_body_mentions_promoted_sources(self):
        payload = {
            "generated_at": "2027-01-01T00:00:00+09:00", "mode": "no-key",
            "sources_checked": 1, "sources_total": 1, "changed": 0, "errors": [],
            "candidates": [],
            "seasonal": {"active_event_ids": ["event-test-hatsuhin"],
                         "promoted_sources": ["rakuten-event"]},
        }
        self.assertIn("rakuten-event", patrol.pr_body(payload, {}))
        quiet = {**payload, "seasonal": {"active_event_ids": [], "promoted_sources": []}}
        self.assertNotIn("季節イベント", patrol.pr_body(quiet, {}))


class ValidateTest(unittest.TestCase):
    def errors_for(self, event=None, drafts=None):
        event = event or dict(EVENT)
        drafts = drafts if drafts is not None else [(pathlib.Path("d.yaml"), draft())]
        errors: list[str] = []
        checker = validate.Checker("event")
        validate.check_event(checker, event)
        for path, data in drafts:
            c = validate.Checker(path.name)
            validate.check_deal(c, data, draft=True)
            errors += c.errors
        return errors + validate.check_links([event], drafts, {"rakuten-event"})

    def test_valid_event_and_draft(self):
        self.assertEqual(self.errors_for(), [])

    def test_unknown_source_is_rejected(self):
        errors = self.errors_for(event={**EVENT, "sources": ["no-such-source"]})
        self.assertTrue(any("no-such-source" in e for e in errors), errors)

    def test_missing_draft_reference_is_rejected(self):
        errors = self.errors_for(event={**EVENT, "draft_ids": ["deal-missing"]})
        self.assertTrue(any("deal-missing" in e for e in errors), errors)

    def test_draft_event_id_must_exist(self):
        errors = self.errors_for(drafts=[(pathlib.Path("d.yaml"), draft(event_id="event-missing"))])
        self.assertTrue(any("event-missing" in e for e in errors), errors)

    def test_draft_must_stay_draft(self):
        errors = self.errors_for(drafts=[(pathlib.Path("d.yaml"), draft(status="active"))])
        self.assertTrue(any("status must be 'draft'" in e for e in errors), errors)

    def test_draft_requires_start_at(self):
        errors = self.errors_for(drafts=[(pathlib.Path("d.yaml"), draft(start_at=None))])
        self.assertTrue(any("start_at is required" in e for e in errors), errors)

    def test_event_window_must_be_ordered(self):
        event = {**EVENT, "window": {"start": "2027-01-03", "end": "2027-01-01"}}
        checker = validate.Checker("event")
        validate.check_event(checker, event)
        self.assertTrue(any("window.end" in e for e in checker.errors), checker.errors)

    def test_event_fields_are_strict(self):
        checker = validate.Checker("event")
        validate.check_event(checker, {**EVENT, "certainty": "lottery", "lead_days": -1,
                                       "unknown": 1})
        joined = "\n".join(checker.errors)
        self.assertIn("certainty must be one of", joined)
        self.assertIn("lead_days must be an integer", joined)
        self.assertIn("unknown field unknown", joined)


class RepoCalendarTest(unittest.TestCase):
    def test_repository_calendar_matches_its_sources(self):
        root = pathlib.Path(validate.ROOT)
        calendar = seasonal.load_calendar(root / "data/events_calendar.yml")
        source_ids = validate.load_source_ids()
        self.assertTrue(calendar["events"])
        for event in calendar["events"]:
            self.assertTrue(set(event["sources"]) <= source_ids, event["id"])


if __name__ == "__main__":
    unittest.main()
