#!/usr/bin/env python3
"""Validate deal YAML + guide frontmatter against schema_version 1.

Also checks the seasonal calendar (data/events_calendar.yml) and the 予告 draft
area (data/deals-drafts/, status: draft only). Contract: packages/core/src/types.ts
(+ categories.ts, events.ts). Real YAML parsing via pyyaml (tools/requirements.txt).
Every violation is printed as its own line and the exit code is 1; success prints
"OK: N deals, M guides, K events, J drafts".
"""
import datetime
import json
import pathlib
import re
import sys
from urllib.parse import urlparse

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
TAG_FILE = ROOT / "packages/core/src/deal-tags.json"
SOURCES_FILE = ROOT / "data/sources.yaml"
EVENTS_FILE = ROOT / "data/events_calendar.yml"
DRAFT_DIR = ROOT / "data/deals-drafts"
VOCABULARY = json.loads(TAG_FILE.read_text(encoding="utf-8"))
DEAL_TAGS = set(VOCABULARY["canonical"])
ALIASES = VOCABULARY["aliases"]
LEGACY_BY_ID = VOCABULARY["legacyById"]

CATEGORIES = {"points", "money", "telecom-infra", "shopping-food", "travel-leisure",
              "government", "car", "housing", "subscription", "parenting-education", "pet"}
GRADES = {"S", "A", "B", "C"}
VERIFICATION_STATUSES = {"pending", "verified", "rejected"}
CERTAINTIES = {"certain", "estimated", "lottery"}
DEADLINE_KINDS = {"entry", "purchase", "use", "grant", "other"}
# `expired` is derived from end_at (dealStatus()), never stored.
DEAL_STATUSES = {"active", "archived", "needs_review"}
GUIDE_STATUSES = {"draft", "published", "archived", "needs_review"}
HOUSEHOLD_KEYS = {"has_child", "has_pet", "has_car", "homeowner"}

BASE_REQUIRED = ["schema_version", "id", "type", "title_ja", "summary_ja", "category",
                 "tags", "source_urls", "verification_status", "created_at", "updated_at"]
BASE_OPTIONAL = ["verified_at", "verified_by", "risk_notes", "related_ids"]
DEAL_REQUIRED = BASE_REQUIRED + ["merchant", "value_min_jpy", "value_max_jpy",
                                 "required_spend_jpy", "certainty", "deadlines", "region",
                                 "eligibility", "eligibility_structured", "steps", "status"]
DEAL_ALLOWED = set(DEAL_REQUIRED) | set(BASE_OPTIONAL) | {"grade", "start_at", "end_at",
                                                         "verification_due_at"}
GUIDE_REQUIRED = BASE_REQUIRED + ["status"]
GUIDE_ALLOWED = set(GUIDE_REQUIRED) | set(BASE_OPTIONAL) | {"noindex"}

EVENT_CERTAINTIES = {"certain", "estimated"}
EVENT_REQUIRED = ["id", "title_ja", "summary_ja", "window", "lead_days", "certainty",
                  "categories", "tags", "sources"]
EVENT_ALLOWED = set(EVENT_REQUIRED) | {"draft_ids", "notes_ja"}
MAX_LEAD_DAYS = 120
# `draft` is the 予告 staging state: valid only under data/deals-drafts/.
DRAFT_STATUSES = DEAL_STATUSES | {"draft"}

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DATETIME_JST_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$")
REGION_CODE_RE = re.compile(r"^JP(-\d{2})?$")
REQUIRES_TAG_RE = re.compile(r"^[a-z0-9][a-z0-9-]*(:[a-z0-9][a-z0-9-]*)?$")


class Checker:
    def __init__(self, name: str):
        self.name = name
        self.errors: list[str] = []

    def err(self, msg: str) -> None:
        self.errors.append(f"{self.name}: {msg}")


def is_int(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def check_date(c: Checker, field: str, v) -> None:
    # Unquoted YYYY-MM-DD parses to datetime.date; quoted must match exactly.
    if isinstance(v, datetime.datetime) or not (
            isinstance(v, datetime.date)
            or (isinstance(v, str) and DATE_RE.match(v))):
        c.err(f"{field} must be a YYYY-MM-DD date, got {v!r}")
        return
    if isinstance(v, str):
        try:
            datetime.date.fromisoformat(v)
        except ValueError:
            c.err(f"{field} is not a valid date: {v!r}")


def check_datetime_jst(c: Checker, field: str, v) -> None:
    if isinstance(v, datetime.datetime):
        if v.utcoffset() != datetime.timedelta(hours=9):
            c.err(f"{field} must carry a +09:00 offset, got {v!r}")
        return
    if not (isinstance(v, str) and DATETIME_JST_RE.match(v)):
        c.err(f"{field} must be an ISO datetime with +09:00 offset, got {v!r}")
        return
    try:
        datetime.datetime.fromisoformat(v)
    except ValueError:
        c.err(f"{field} is not a valid datetime: {v!r}")


def check_str_list(c: Checker, field: str, v, *, non_empty: bool = False) -> bool:
    if not isinstance(v, list) or not all(isinstance(x, str) for x in v):
        c.err(f"{field} must be a list of strings, got {v!r}")
        return False
    if non_empty and not v:
        c.err(f"{field} must not be empty")
        return False
    return True


def check_source_urls(c: Checker, v) -> None:
    if not check_str_list(c, "source_urls", v, non_empty=True):
        return
    for url in v:
        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            c.err(f"source_urls entry is not a valid http(s) URL: {url!r}")


def check_vocabulary(c: Checker) -> None:
    if len(DEAL_TAGS) != len(VOCABULARY["canonical"]) or not 20 <= len(DEAL_TAGS) <= 30:
        c.err("expected 20-30 distinct canonical deal tags")
    for alias, target in ALIASES.items():
        if alias in DEAL_TAGS or target not in DEAL_TAGS:
            c.err(f"invalid alias {alias!r} -> {target!r}")
    for deal_id, mapping in LEGACY_BY_ID.items():
        for raw, target in mapping.items():
            if raw in DEAL_TAGS or raw in ALIASES or (target is not None and target not in DEAL_TAGS):
                c.err(f"{deal_id}: invalid legacy tag mapping {raw!r} -> {target!r}")


def check_deal_tags(c: Checker, data: dict) -> None:
    legacy = LEGACY_BY_ID.get(str(data.get("id")), {})
    merchant = str(data.get("merchant", "")).strip().casefold()
    for raw in data["tags"]:
        tag = legacy.get(raw, ALIASES.get(raw, raw))
        if tag is None:
            continue
        if merchant in (raw.casefold(), tag.casefold()):
            c.err(f"tags entry {raw!r} duplicates merchant")
        elif tag not in DEAL_TAGS:
            c.err(f"unknown deal tag {raw!r} (see {TAG_FILE.name})")


def check_base(c: Checker, data: dict, kind: str, extra_allowed: tuple = ()) -> None:
    required = DEAL_REQUIRED if kind == "deal" else GUIDE_REQUIRED
    allowed = (DEAL_ALLOWED if kind == "deal" else GUIDE_ALLOWED) | set(extra_allowed)
    for field in required:
        if field not in data:
            c.err(f"missing required field {field}")
    for field in data:
        if field not in allowed:
            c.err(f"unknown field {field} (not in schema_version 1)")

    if "schema_version" in data and not (is_int(data["schema_version"])
                                         and data["schema_version"] == 1):
        c.err(f"schema_version must be 1, got {data['schema_version']!r}")
    if "id" in data:
        if not isinstance(data["id"], str) or not data["id"].startswith(f"{kind}-"):
            c.err(f"id must be a string starting with '{kind}-', got {data['id']!r}")
    if "type" in data and data["type"] != kind:
        c.err(f"type must be '{kind}', got {data['type']!r}")
    for field in ("title_ja", "summary_ja"):
        if field in data and not (isinstance(data[field], str) and data[field].strip()):
            c.err(f"{field} must be a non-empty string")
    if "category" in data and data["category"] not in CATEGORIES:
        c.err(f"unknown category {data['category']!r}")
    if "tags" in data and check_str_list(c, "tags", data["tags"]) and kind == "deal":
        check_deal_tags(c, data)
    if "source_urls" in data:
        check_source_urls(c, data["source_urls"])
    if "verification_status" in data:
        vs = data["verification_status"]
        if vs not in VERIFICATION_STATUSES:
            c.err(f"verification_status must be one of {sorted(VERIFICATION_STATUSES)}, got {vs!r}")
        elif vs == "verified":
            for field in ("verified_at", "verified_by"):
                if not data.get(field):
                    c.err(f"{field} is required when verification_status is verified")
    if data.get("verified_at") is not None:
        check_date(c, "verified_at", data["verified_at"])
    if data.get("verified_by") is not None and not isinstance(data["verified_by"], str):
        c.err("verified_by must be a string")
    for field in ("created_at", "updated_at"):
        if field in data:
            check_datetime_jst(c, field, data[field])
    if "risk_notes" in data:
        check_str_list(c, "risk_notes", data["risk_notes"])
    if "related_ids" in data:
        check_str_list(c, "related_ids", data["related_ids"])


def check_jpy(c: Checker, field: str, v) -> None:
    if v is not None and not (is_int(v) and v >= 0):
        c.err(f"{field} must be a non-negative integer or null, got {v!r}")


def check_eligibility_structured(c: Checker, v) -> None:
    if not isinstance(v, dict):
        c.err(f"eligibility_structured must be a mapping, got {v!r}")
        return
    for field in ("region_codes", "new_customer_only", "requires"):
        if field not in v:
            c.err(f"eligibility_structured missing {field}")
    for field in v:
        if field not in {"region_codes", "new_customer_only", "requires", "household"}:
            c.err(f"eligibility_structured has unknown field {field}")
    if "region_codes" in v and check_str_list(c, "eligibility_structured.region_codes",
                                               v["region_codes"]):
        for code in v["region_codes"]:
            if not REGION_CODE_RE.match(code):
                c.err(f"region_codes entry must look like JP or JP-13, got {code!r}")
    if "new_customer_only" in v and v["new_customer_only"] is not None \
            and not isinstance(v["new_customer_only"], bool):
        c.err(f"new_customer_only must be true/false/null, got {v['new_customer_only']!r}")
    if "requires" in v and check_str_list(c, "eligibility_structured.requires", v["requires"]):
        for tag in v["requires"]:
            if not REQUIRES_TAG_RE.match(tag):
                c.err(f"requires entry must be a lowercase hyphenated tag, got {tag!r}")
    household = v.get("household")
    if household is not None:
        if not isinstance(household, dict):
            c.err(f"household must be a mapping or null, got {household!r}")
        else:
            for key, val in household.items():
                if key not in HOUSEHOLD_KEYS:
                    c.err(f"household has unknown key {key}")
                elif not isinstance(val, bool):
                    c.err(f"household.{key} must be true/false, got {val!r}")


def check_deal(c: Checker, data: dict, *, draft: bool = False) -> None:
    check_base(c, data, "deal", ("event_id",) if draft else ())
    if "merchant" in data and not (isinstance(data["merchant"], str) and data["merchant"].strip()):
        c.err("merchant must be a non-empty string")
    if "grade" in data and data["grade"] not in GRADES:
        c.err(f"grade must be one of {sorted(GRADES)}, got {data['grade']!r}")
    if data.get("verification_due_at") is not None:
        check_datetime_jst(c, "verification_due_at", data["verification_due_at"])
    # 速報 (pending) entries are unverified: they need an expiry and no S/A rank.
    # Drafts are unpublished, so the 速報 rules apply only once they go live.
    if not draft and data.get("verification_status") == "pending":
        if not data.get("verification_due_at"):
            c.err("verification_due_at is required when verification_status is pending")
        if data.get("grade") in {"S", "A"}:
            c.err("verification_status 'pending' must not be graded S or A (速報にS/Aは出さない)")
    for field in ("value_min_jpy", "value_max_jpy", "required_spend_jpy"):
        if field in data:
            check_jpy(c, field, data[field])
    lo, hi = data.get("value_min_jpy"), data.get("value_max_jpy")
    if is_int(lo) and is_int(hi) and lo > hi:
        c.err(f"value_min_jpy ({lo}) must not exceed value_max_jpy ({hi})")
    if "certainty" in data and data["certainty"] not in CERTAINTIES:
        c.err(f"certainty must be one of {sorted(CERTAINTIES)}, got {data['certainty']!r}")
    # A lottery must never be presented as top-grade certain value.
    if data.get("certainty") == "lottery" and data.get("grade") == "S":
        c.err("certainty 'lottery' must not be graded S")
    for field in ("start_at", "end_at"):
        if data.get(field) is not None:
            check_datetime_jst(c, field, data[field])
    start, end = data.get("start_at"), data.get("end_at")
    if isinstance(start, str) and isinstance(end, str) \
            and DATETIME_JST_RE.match(start) and DATETIME_JST_RE.match(end) and end < start:
        c.err(f"end_at ({end}) is before start_at ({start})")
    if "deadlines" in data:
        if not isinstance(data["deadlines"], list):
            c.err(f"deadlines must be a list, got {data['deadlines']!r}")
        else:
            for i, d in enumerate(data["deadlines"]):
                where = f"deadlines[{i}]"
                if not isinstance(d, dict):
                    c.err(f"{where} must be a mapping, got {d!r}")
                    continue
                for field in d:
                    if field not in {"kind", "at", "label_ja"}:
                        c.err(f"{where} has unknown field {field}")
                if d.get("kind") not in DEADLINE_KINDS:
                    c.err(f"{where}.kind must be one of {sorted(DEADLINE_KINDS)}, got {d.get('kind')!r}")
                if "at" not in d:
                    c.err(f"{where} missing at")
                else:
                    check_datetime_jst(c, f"{where}.at", d["at"])
                if "label_ja" in d and not isinstance(d["label_ja"], str):
                    c.err(f"{where}.label_ja must be a string")
    if "region" in data and not (isinstance(data["region"], str) and data["region"].strip()):
        c.err("region must be a non-empty string")
    if "eligibility" in data:
        check_str_list(c, "eligibility", data["eligibility"], non_empty=True)
    if "eligibility_structured" in data:
        check_eligibility_structured(c, data["eligibility_structured"])
    if "steps" in data:
        check_str_list(c, "steps", data["steps"], non_empty=True)
    if "status" in data:
        if data["status"] == "expired":
            c.err("status 'expired' must not be stored; it is derived from end_at")
        elif data["status"] not in (DRAFT_STATUSES if draft else DEAL_STATUSES):
            c.err(f"status must be one of {sorted(DRAFT_STATUSES if draft else DEAL_STATUSES)}, "
                  f"got {data['status']!r}")
    if draft:
        # 予告の下書きは data/deals/ に移して公開する（status を active に直す）。
        if data.get("status") != "draft":
            c.err("status must be 'draft' under data/deals-drafts/ "
                  "(set status: active and move the file to data/deals/ to publish)")
        if not data.get("start_at"):
            c.err("start_at is required for 予告 drafts")


def check_guide(c: Checker, data: dict) -> None:
    check_base(c, data, "guide")
    if "noindex" in data and not isinstance(data["noindex"], bool):
        c.err(f"noindex must be true/false, got {data['noindex']!r}")
    if "status" in data and data["status"] not in GUIDE_STATUSES:
        c.err(f"status must be one of {sorted(GUIDE_STATUSES)}, got {data['status']!r}")


def load_deal(path: pathlib.Path, errors: list[str]):
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as e:
        errors.append(f"{path.name}: YAML parse error: {e}")
        return None
    if not isinstance(data, dict):
        errors.append(f"{path.name}: top level must be a mapping")
        return None
    return data


def load_guide(path: pathlib.Path, errors: list[str]):
    text = path.read_text(encoding="utf-8")
    if not text.startswith("---\n"):
        errors.append(f"{path.name}: missing frontmatter (file must start with ---)")
        return None
    fm_text, sep, _body = text[4:].partition("\n---\n")
    if not sep and not text[4:].endswith("\n---"):
        errors.append(f"{path.name}: frontmatter is not closed (no closing ---)")
        return None
    try:
        data = yaml.safe_load(fm_text)
    except yaml.YAMLError as e:
        errors.append(f"{path.name}: frontmatter YAML parse error: {e}")
        return None
    if not isinstance(data, dict):
        errors.append(f"{path.name}: frontmatter must be a mapping")
        return None
    return data


def date_str(value) -> str:
    return value.isoformat() if isinstance(value, datetime.date) else str(value)


def check_event(c: Checker, data: dict) -> None:
    for field in EVENT_REQUIRED:
        if field not in data:
            c.err(f"missing required field {field}")
    for field in data:
        if field not in EVENT_ALLOWED:
            c.err(f"unknown field {field} (not in the seasonal event schema)")
    if not (isinstance(data.get("id"), str) and data["id"].startswith("event-")):
        c.err(f"id must be a string starting with 'event-', got {data.get('id')!r}")
    for field in ("title_ja", "summary_ja"):
        if field in data and not (isinstance(data[field], str) and data[field].strip()):
            c.err(f"{field} must be a non-empty string")
    window = data.get("window")
    if not isinstance(window, dict):
        c.err(f"window must be a mapping with start/end, got {window!r}")
    else:
        for field in window:
            if field not in {"start", "end"}:
                c.err(f"window has unknown field {field}")
        for field in ("start", "end"):
            if field not in window:
                c.err(f"window missing {field}")
            else:
                check_date(c, f"window.{field}", window[field])
        if isinstance(window.get("start"), (datetime.date, str)) \
                and isinstance(window.get("end"), (datetime.date, str)):
            try:
                if date_str(window["end"]) < date_str(window["start"]):
                    c.err(f"window.end ({date_str(window['end'])}) is before "
                          f"window.start ({date_str(window['start'])})")
            except (TypeError, ValueError):
                pass  # already reported by check_date
    lead = data.get("lead_days")
    if not (is_int(lead) and 0 <= lead <= MAX_LEAD_DAYS):
        c.err(f"lead_days must be an integer between 0 and {MAX_LEAD_DAYS}, got {lead!r}")
    if "certainty" in data and data["certainty"] not in EVENT_CERTAINTIES:
        c.err(f"certainty must be one of {sorted(EVENT_CERTAINTIES)}, got {data['certainty']!r}")
    if "categories" in data and check_str_list(c, "categories", data["categories"], non_empty=True):
        for category in data["categories"]:
            if category not in CATEGORIES:
                c.err(f"unknown category {category!r}")
    if "tags" in data and check_str_list(c, "tags", data["tags"], non_empty=True):
        for raw in data["tags"]:
            if ALIASES.get(raw, raw) not in DEAL_TAGS:
                c.err(f"unknown event tag {raw!r} (see {TAG_FILE.name})")
    if "sources" in data:
        # sources.yaml との突き合わせは main() でまとめて行う。
        check_str_list(c, "sources", data["sources"], non_empty=True)
    if "draft_ids" in data:
        check_str_list(c, "draft_ids", data["draft_ids"])
    if "notes_ja" in data:
        check_str_list(c, "notes_ja", data["notes_ja"])


def load_source_ids() -> set[str]:
    try:
        data = yaml.safe_load(SOURCES_FILE.read_text(encoding="utf-8")) or {}
    except (OSError, yaml.YAMLError):
        return set()
    return {str(s["id"]) for s in data.get("sources") or [] if isinstance(s, dict) and s.get("id")}


def load_events(errors: list[str]) -> list[tuple[pathlib.Path, dict]]:
    if not EVENTS_FILE.exists():
        errors.append(f"{EVENTS_FILE.name}: file is missing")
        return []
    try:
        calendar = yaml.safe_load(EVENTS_FILE.read_text(encoding="utf-8"))
    except yaml.YAMLError as e:
        errors.append(f"{EVENTS_FILE.name}: YAML parse error: {e}")
        return []
    if not isinstance(calendar, dict):
        errors.append(f"{EVENTS_FILE.name}: top level must be a mapping")
        return []
    for field in calendar:
        if field not in {"schema_version", "events"}:
            errors.append(f"{EVENTS_FILE.name}: unknown field {field}")
    if not (is_int(calendar.get("schema_version")) and calendar["schema_version"] == 1):
        errors.append(f"{EVENTS_FILE.name}: schema_version must be 1")
    raw_events = calendar.get("events")
    if not isinstance(raw_events, list):
        errors.append(f"{EVENTS_FILE.name}: events must be a list")
        return []
    events: list[tuple[pathlib.Path, dict]] = []
    for index, event in enumerate(raw_events):
        if not isinstance(event, dict):
            errors.append(f"{EVENTS_FILE.name}[{index}]: must be a mapping")
            continue
        c = Checker(f"{EVENTS_FILE.name}[{event.get('id', index)}]")
        check_event(c, event)
        errors += c.errors
        events.append((EVENTS_FILE, event))
    return events


def load_drafts(errors: list[str]) -> list[tuple[pathlib.Path, dict]]:
    if not DRAFT_DIR.is_dir():
        errors.append(f"{DRAFT_DIR.name}/: directory is missing")
        return []
    drafts: list[tuple[pathlib.Path, dict]] = []
    for path in sorted(p for p in DRAFT_DIR.iterdir() if p.suffix in {".yaml", ".yml"}):
        data = load_deal(path, errors)
        if data is None:
            continue
        c = Checker(f"{DRAFT_DIR.name}/{path.name}")
        check_deal(c, data, draft=True)
        errors += c.errors
        drafts.append((path, data))
    return drafts


def check_links(events: list[dict], drafts: list[tuple[pathlib.Path, dict]],
                source_ids: set[str]) -> list[str]:
    """イベント ↔ sources.yaml ↔ 予告下書きの相互参照を検証する。"""
    errors: list[str] = []
    event_ids: set[str] = set()
    for event in events:
        event_id = event.get("id")
        if not isinstance(event_id, str):
            continue
        if event_id in event_ids:
            errors.append(f"{EVENTS_FILE.name}: duplicate event id {event_id}")
        event_ids.add(event_id)
    draft_ids = {d.get("id") for _p, d in drafts if isinstance(d.get("id"), str)}
    for event in events:
        event_id = event.get("id")
        for source_id in event.get("sources") or []:
            if isinstance(source_id, str) and source_ids and source_id not in source_ids:
                errors.append(f"{EVENTS_FILE.name}[{event_id}]: sources entry {source_id!r} "
                              f"is not in {SOURCES_FILE.name}")
        for draft_id in event.get("draft_ids") or []:
            if isinstance(draft_id, str) and draft_id not in draft_ids:
                errors.append(f"{EVENTS_FILE.name}[{event_id}]: draft_ids entry {draft_id!r} "
                              f"does not exist in {DRAFT_DIR.name}/")
    for path, draft in drafts:
        event_id = draft.get("event_id")
        if isinstance(event_id, str) and event_id not in event_ids:
            errors.append(f"{DRAFT_DIR.name}/{path.name}: event_id {event_id!r} "
                          f"is not in {EVENTS_FILE.name}")
    return errors


def main() -> int:
    vocab = Checker(TAG_FILE.name)
    check_vocabulary(vocab)
    errors = vocab.errors
    items: list[tuple[pathlib.Path, dict]] = []

    deal_files = sorted(p for p in (ROOT / "data/deals").iterdir() if p.suffix in {".yaml", ".yml"})
    guide_files = sorted((ROOT / "content/guides").glob("*.md"))
    for path in deal_files:
        data = load_deal(path, errors)
        if data is None:
            continue
        c = Checker(path.name)
        check_deal(c, data)
        errors += c.errors
        items.append((path, data))
    for path in guide_files:
        data = load_guide(path, errors)
        if data is None:
            continue
        c = Checker(path.name)
        check_guide(c, data)
        errors += c.errors
        items.append((path, data))
    events = load_events(errors)
    drafts = load_drafts(errors)

    published: dict[str, str] = {}
    for path, data in items:
        item_id = data.get("id")
        if isinstance(item_id, str):
            if item_id in published:
                errors.append(f"{path.name}: duplicate id {item_id} (also in {published[item_id]})")
            published[item_id] = path.name
    published_ids = set(published)
    # 下書きも id を予約する（公開時に既存 id と衝突させない）。
    for path, data in drafts:
        item_id = data.get("id")
        if not isinstance(item_id, str):
            continue
        where = f"{DRAFT_DIR.name}/{path.name}"
        if item_id in published:
            errors.append(f"{where}: duplicate id {item_id} (also in {published[item_id]})")
        published[item_id] = where
    for path, data in items:
        for rel in data.get("related_ids") or []:
            if isinstance(rel, str) and rel == data.get("id"):
                errors.append(f"{path.name}: related_ids must not reference itself")
            elif isinstance(rel, str) and rel not in published_ids:
                errors.append(f"{path.name}: related_ids entry {rel!r} does not exist")

    errors += check_links([event for _p, event in events], drafts, load_source_ids())

    counts = (f"{len(deal_files)} deals, {len(guide_files)} guides, "
              f"{len(events)} events, {len(drafts)} drafts")
    if errors:
        for e in errors:
            print(f"ERROR: {e}")
        print(f"FAILED: {len(errors)} error(s) in {counts}")
        return 1
    print(f"OK: {counts}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
