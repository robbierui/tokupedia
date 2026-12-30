#!/usr/bin/env python3
"""One-off migration: seed data (pre-schema) -> schema_version 1.

Contract: packages/core/src/types.ts. Migrates data/deals/*.yaml (20) and
content/guides/*.md frontmatter (7). Guide bodies are left byte-identical.
Deal substantive content is unchanged except: value_jpy_estimate is split
into value_min_jpy/value_max_jpy/required_spend_jpy/certainty, and the
literal token "value_jpy_estimate" in risk_notes becomes 「金額」.

Per-deal judgment calls live in DEAL_OVERRIDES below; anything not
determinable from the seed text is left null / [] rather than fabricated.
Run once; refuses to re-run on already-migrated files.
"""
import pathlib
import re
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
SEED_TS = "2026-12-30T00:00:00+09:00"

# id -> dict(min, max, spend, certainty, new_only, requires, household, deadline)
# deadline: (kind, label_ja) using the deal's end_at, or None.
# max=None means "take the old value_jpy_estimate".
DEAL_OVERRIDES = {
    # --- fixed amount: min == max, certainty=certain ---
    "deal-ahamo-mnp-20000": dict(min=20000, max=None, spend=None, certainty="certain",
        new_only=True, requires=["carrier:mnp", "account:d-account"], household=None, deadline=None),
    "deal-rakuten-card-new-member": dict(min=5000, max=None, spend=None, certainty="certain",
        new_only=True, requires=[], household=None, deadline=None),  # applying for the card itself; holding it disqualifies
    "deal-rakuten-mobile-mnp-10000": dict(min=10000, max=None, spend=None, certainty="certain",
        new_only=True, requires=["carrier:mnp"], household=None, deadline=None),
    "deal-smbc-card-nl-smart-touch": dict(min=5000, max=None, spend=None, certainty="certain",
        new_only=True, requires=[], household=None, deadline=None),  # applying for the card itself; holding it disqualifies
    "deal-spotify-premium-3months-free": dict(min=3240, max=None, spend=0, certainty="certain",
        new_only=True, requires=[], household=None, deadline=None),
    "deal-tokyo-app-11000-points": dict(min=11000, max=None, spend=None, certainty="certain",
        new_only=None, requires=["mynumber-card"], household=None,
        deadline=("entry", "申込期限")),
    "deal-unext-31days-free": dict(min=2689, max=None, spend=0, certainty="certain",
        new_only=True, requires=[], household=None, deadline=None),
    # --- 「最大X」: max=X, min only when determinable, certainty=estimated ---
    "deal-cev-ev-subsidy-2027": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=None, requires=[], household={"has_car": True}, deadline=None),
    "deal-window-renovation-2026": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=None, requires=[], household={"homeowner": True},
        deadline=("entry", "交付申請期限")),
    "deal-high-school-tuition-support": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=[], household={"has_child": True}, deadline=None),
    "deal-linemo-mnp-20000-2027-01": dict(min=14000, max=None, spend=None, certainty="estimated",
        new_only=True, requires=[], household=None,  # new-number contracts also qualify, so carrier:mnp is not required
        deadline=("entry", "申込・開通期限")),
    # --- 試算 (estimate): min=null, max=old estimate, certainty=estimated ---
    "deal-nisa-tax-free-investment": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=["account:nisa"], household=None, deadline=None),
    "deal-ideco-2026-limit-raise": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=["account:ideco"], household=None, deadline=None),
    "deal-furusato-nozei": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=[], household=None, deadline=None),  # ¥2,000 self-pay is not required_spend
    "deal-child-allowance-expanded": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=[], household={"has_child": True}, deadline=None),
    "deal-aeon-thanks-day-5off": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=["payment:aeon-card-or-waon"], household=None, deadline=None),
    "deal-rakuten-ichiba-5-0-day": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=["card:rakuten-card"], household=None, deadline=None),
    "deal-welcia-waon-point-15x": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=["payment:waon-point"], household=None, deadline=None),
    "deal-smart-ex-hayatoku-21": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=["membership:smart-ex"], household=None, deadline=None),
    "deal-jal-new-year-sale-2027": dict(min=None, max=None, spend=None, certainty="estimated",
        new_only=False, requires=[], household=None,
        deadline=("purchase", "セール終了")),
}

DEAL_FIELD_ORDER = [
    "schema_version", "id", "type", "title_ja", "summary_ja", "category", "tags",
    "merchant", "grade", "value_min_jpy", "value_max_jpy", "required_spend_jpy",
    "certainty", "start_at", "end_at", "deadlines", "region", "eligibility",
    "eligibility_structured", "steps", "risk_notes", "source_urls",
    "verification_status", "verified_at", "verified_by", "created_at",
    "updated_at", "status", "related_ids",
]
GUIDE_FIELD_ORDER = [
    "schema_version", "id", "type", "title_ja", "summary_ja", "category", "tags",
    "source_urls", "verification_status", "verified_at", "verified_by",
    "created_at", "updated_at", "status",
]
FLOW_LIST_FIELDS = {"tags", "related_ids", "region_codes", "requires"}


class FlowList(list):
    pass


class Dumper(yaml.SafeDumper):
    pass


_PLAIN_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9\-_./]*$")
_DATE_LIKE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")


def _repr_str(dumper, data):
    # Plain for simple ASCII tokens (ids, enums); double-quoted otherwise
    # (Japanese text, URLs with query strings, dates/timestamps).
    if _PLAIN_RE.match(data) and not _DATE_LIKE_RE.match(data) \
            and data not in {"true", "false", "null", "yes", "no", "on", "off"}:
        return dumper.represent_scalar("tag:yaml.org,2002:str", data, style="")
    return dumper.represent_scalar("tag:yaml.org,2002:str", data, style='"')


def _repr_flow_list(dumper, data):
    return dumper.represent_sequence("tag:yaml.org,2002:seq", data, flow_style=True)


Dumper.add_representer(str, _repr_str)
Dumper.add_representer(FlowList, _repr_flow_list)


def dump_yaml(obj) -> str:
    return yaml.dump(obj, Dumper=Dumper, allow_unicode=True, sort_keys=False,
                     default_flow_style=False, width=10000)


def ordered(d: dict, order: list) -> dict:
    out = {}
    for key in order:
        if key in d:
            value = d[key]
            if key in FLOW_LIST_FIELDS and isinstance(value, list):
                value = FlowList(value)
            out[key] = value
    extra = set(d) - set(order)
    assert not extra, f"unhandled fields: {extra}"
    return out


def migrate_deal(path: pathlib.Path) -> dict:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    deal_id = data["id"]
    assert "value_jpy_estimate" in data, f"{path.name}: already migrated?"
    assert deal_id in DEAL_OVERRIDES, f"{path.name}: no override for {deal_id}"
    ov = DEAL_OVERRIDES[deal_id]
    estimate = data.pop("value_jpy_estimate")

    data["schema_version"] = 1
    data["value_min_jpy"] = ov["min"]
    data["value_max_jpy"] = estimate if ov["max"] is None else ov["max"]
    data["required_spend_jpy"] = ov["spend"]
    data["certainty"] = ov["certainty"]
    if ov["deadline"] is None:
        assert "end_at" not in data, f"{deal_id}: end_at present but no deadline mapping"
        data["deadlines"] = []
    else:
        kind, label = ov["deadline"]
        assert "end_at" in data, f"{deal_id}: deadline mapping but no end_at"
        data["deadlines"] = [{"kind": kind, "at": data["end_at"], "label_ja": label}]
    region_codes = {"全国": ["JP"], "東京都": ["JP-13"]}[data["region"]]
    data["eligibility_structured"] = {
        "region_codes": FlowList(region_codes),
        "new_customer_only": ov["new_only"],
        "requires": FlowList(ov["requires"]),
        "household": ov["household"],
    }
    data["verification_status"] = "verified"
    data["created_at"] = SEED_TS
    data["updated_at"] = SEED_TS
    assert data["status"] == "active", f"{deal_id}: unexpected status {data['status']}"
    data["risk_notes"] = [n.replace("value_jpy_estimate", "金額")
                          for n in data.get("risk_notes", [])]

    text = dump_yaml(ordered(data, DEAL_FIELD_ORDER))
    assert "value_jpy_estimate" not in text, f"{deal_id}: token remains"
    path.write_text(text, encoding="utf-8")
    return data


def migrate_guide(path: pathlib.Path) -> None:
    text = path.read_text(encoding="utf-8")
    assert text.startswith("---\n"), f"{path.name}: no frontmatter"
    fm_text, sep, body = text[4:].partition("\n---\n")
    assert sep, f"{path.name}: frontmatter not closed"
    data = yaml.safe_load(fm_text)
    assert "schema_version" not in data, f"{path.name}: already migrated?"
    data["schema_version"] = 1
    data["verification_status"] = "verified"
    data["created_at"] = SEED_TS
    data["updated_at"] = SEED_TS
    path.write_text("---\n" + dump_yaml(ordered(data, GUIDE_FIELD_ORDER)) + "---\n" + body,
                    encoding="utf-8")


def main() -> int:
    deal_files = sorted((ROOT / "data/deals").glob("*.yaml"))
    guide_files = sorted((ROOT / "content/guides").glob("*.md"))
    assert len(deal_files) == 20, f"expected 20 deals, found {len(deal_files)}"
    assert len(guide_files) == 7, f"expected 7 guides, found {len(guide_files)}"
    migrated = [migrate_deal(f) for f in deal_files]
    assert {d["id"] for d in migrated} == set(DEAL_OVERRIDES), "override table / files mismatch"
    for f in guide_files:
        migrate_guide(f)
    print(f"migrated {len(migrated)} deals, {len(guide_files)} guides")
    return 0


if __name__ == "__main__":
    sys.exit(main())
