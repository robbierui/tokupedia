"""季節イベントカレンダー（data/events_calendar.yml）の読み込みと窗口期判定。

巡回（tools/patrol.py）が窗口期内のソースを hot へ昇格するのに使う。
規則は packages/core/src/events.ts と揃える: 日付は JST、終了日は当日を含む。
"""
from __future__ import annotations

import datetime
from pathlib import Path

import yaml

JST = datetime.timezone(datetime.timedelta(hours=9))
PHASES = ("active", "lead", "upcoming", "ended")
EMPTY = {"schema_version": 1, "events": []}


def load_calendar(path: Path) -> dict:
    """カレンダーを読む。ファイルが無いビルド根（テスト等）は空として扱う。"""
    if not path.exists():
        return dict(EMPTY)
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    if not isinstance(data, dict):
        raise ValueError(f"{path.name}: top level must be a mapping")
    events = data.get("events") or []
    if not isinstance(events, list):
        raise ValueError(f"{path.name}: events must be a list")
    return {"schema_version": data.get("schema_version", 1), "events": events}


def as_date(value) -> datetime.date:
    # 引用符なしの YYYY-MM-DD は datetime.date に、時刻つきは datetime になる。
    if isinstance(value, datetime.datetime):
        return value.date()
    if isinstance(value, datetime.date):
        return value
    return datetime.date.fromisoformat(str(value))


def window(event: dict) -> tuple[datetime.datetime, datetime.datetime]:
    w = event.get("window") or {}
    start = datetime.datetime.combine(as_date(w["start"]), datetime.time(0, 0, 0), JST)
    end = datetime.datetime.combine(as_date(w["end"]), datetime.time(23, 59, 59), JST)
    return start, end


def phase(event: dict, now: datetime.datetime) -> str:
    start, end = window(event)
    if now > end:
        return "ended"
    if now >= start:
        return "active"
    lead_days = max(0, int(event.get("lead_days") or 0))
    return "lead" if now >= start - datetime.timedelta(days=lead_days) else "upcoming"


def active_events(events: list[dict], now: datetime.datetime) -> list[dict]:
    return [e for e in events if phase(e, now) == "active"]


def promoted_source_ids(events: list[dict], now: datetime.datetime) -> set[str]:
    """窗口期が開催中のイベントが指定するソース id（巡回で hot に昇格する）。"""
    return {sid for e in active_events(events, now) for sid in e.get("sources") or []}


def effective_frequency(source: dict, promoted: set[str]) -> str:
    """窗口期の昇格は上書きのみ。sources.yaml の frequency 自体は変えない。"""
    return "hot" if source.get("id") in promoted else (source.get("frequency") or "daily")
