#!/usr/bin/env python3
"""トクペディア巡回 MVP。

公式ソース白名单（data/sources.yaml）を抓取し、前回ハッシュ
（data/patrol-state.json）と比較して変化のあったページを候補として
data/patrol-candidates.json に出力する。

安全境界:
- verified_at は書かない。data/deals/ は一切変更しない。
- 候補はあくまで「変化の通知」。deal 化は人間（Miki）の審査を経る。
- GROQ_API_KEY がある場合のみ Groq で分類・要約を付ける。無ければ変化一覧のみ。

外リンク差分:
- 一覧ページは本文が同じまま href だけ差し替わる（特設ページの追加）ことがあり、
  本文ハッシュでは拾えない。そこで一覧ページから出るリンク集合を
  前回の巡回（data/patrol-state.json の links）と比較し、新しいリンクを
  候補の証拠（new_links）として出す。リンクは状態を更新するだけで deal は作らない。
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

import yaml
from bs4 import BeautifulSoup
from soupsieve import SelectorSyntaxError

ROOT = Path(__file__).resolve().parent.parent
# スクリプト実行（python3 tools/patrol.py）でも tools パッケージを解決する。
sys.path.insert(0, str(ROOT))
from tools import seasonal  # noqa: E402  (ROOT を sys.path に入れてから読む)

SOURCES = ROOT / "data" / "sources.yaml"
CALENDAR = ROOT / "data" / "events_calendar.yml"
STATE = ROOT / "data" / "patrol-state.json"
CANDIDATES = ROOT / "data" / "patrol-candidates.json"
JST = timezone(timedelta(hours=9))
UA = "Mozilla/5.0 (compatible; tokupedia-patrol/0.1; +https://tokupedia.pages.dev)"

# 収録対象外シグナル（邀请码/法人限定/訪日游客限定など）
EXCLUDE_KEYWORDS = [
    "招待コード", "紹介コード", "招待URL", "法人限定", "法人向け", "事業者向け",
    "訪日", "免税", "tax-free", "tax free", "外国人観光客",
]
# お得シグナル（候補の優先度付け用）
DEAL_KEYWORDS = [
    "キャンペーン", "ポイント", "還元", "クーポン", "セール", "無料", "割引",
    "円分", "プレゼント", "エントリー", "特典", "補助金", "給付",
]

# 外リンク差分の対象外。共通ナビゲーションとSNS共有・素材ファイルは
# 特設ページではないので、差分が毎回鳴り続けないよう除く。
LINK_SKIP_TAGS = ("script", "style", "noscript", "svg", "header", "footer", "nav")
LINK_NOISE_HOSTS = {
    "twitter.com", "x.com", "facebook.com", "instagram.com", "line.me",
    "youtube.com", "tiktok.com", "pinterest.com", "apps.apple.com",
    "play.google.com", "itunes.apple.com",
}
LINK_TRACKING_PREFIXES = ("utm_",)
LINK_TRACKING_PARAMS = {"gclid", "fbclid", "yclid", "msclkid", "_ga", "ref_src", "igshid"}
LINK_ASSET_SUFFIXES = (
    ".pdf", ".zip", ".xlsx", ".xls", ".csv", ".doc", ".docx", ".ppt", ".pptx",
    ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".css", ".js",
    ".mp4", ".mp3", ".json", ".xml",
)
# 状態ファイル（リポジトリに残る）を膨らませないための上限。
LINK_LIMIT = 100


class TextExtractor(HTMLParser):
    SKIP = set(LINK_SKIP_TAGS)

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self._skip += 1

    def handle_endtag(self, tag):
        if tag in self.SKIP and self._skip:
            self._skip -= 1

    def handle_data(self, data):
        if not self._skip:
            t = data.strip()
            if t:
                self.parts.append(t)


def fetch(url: str, timeout: int = 20) -> tuple[int, str]:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ja"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read(2_000_000)
            charset = resp.headers.get_content_charset() or "utf-8"
            return resp.status, raw.decode(charset, errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, ""
    except Exception:
        return 0, ""


def extract_text(page_html: str, selector: str | None = None) -> str:
    if selector is not None:
        soup = BeautifulSoup(page_html, "html.parser")
        page_html = " ".join(str(element) for element in soup.select(selector))
    p = TextExtractor()
    try:
        p.feed(page_html)
    except Exception:
        pass
    text = html.unescape(" ".join(p.parts))
    return re.sub(r"\s+", " ", text).strip()


def text_hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def normalize_link(href: str, base_url: str) -> str | None:
    """比較用にリンクを絶対URLへ正規化する。対象外のリンクは None。"""
    href = href.strip()
    if not href or href.startswith("#"):
        return None
    url = urlsplit(urljoin(base_url, href))
    if url.scheme not in {"http", "https"} or not url.netloc:
        return None
    path = url.path or "/"
    if path.lower().endswith(LINK_ASSET_SUFFIXES):
        return None
    query = urlencode([
        (key, value) for key, value in parse_qsl(url.query, keep_blank_values=True)
        if key.lower() not in LINK_TRACKING_PARAMS
        and not key.lower().startswith(LINK_TRACKING_PREFIXES)
    ])
    return urlunsplit((url.scheme.lower(), url.netloc.lower(), path, query, ""))


def is_listing_self(url: str, base_url: str) -> bool:
    """一覧ページ自身（クエリ違いの絞り込みを含む）は差分の対象にしない。"""
    target, base = urlsplit(url), urlsplit(base_url)
    return target.netloc == base.netloc.lower() and target.path.rstrip("/") == base.path.rstrip("/")


def is_noise_link(host: str) -> bool:
    host = host.lower()
    return any(host == noise or host.endswith(f".{noise}") for noise in LINK_NOISE_HOSTS)


def outbound_links(page_html: str, base_url: str, selector: str | None = None) -> list[dict]:
    """一覧ページから出るリンク（特設ページ等）を URL 順・重複なしで返す。

    本文抽出と同じ範囲を見る（content_selector 指定時はその要素内）。
    header/footer/nav などの共通ナビゲーションは対象外。
    """
    try:
        soup = BeautifulSoup(page_html, "html.parser")
        roots = soup.select(selector) if selector else [soup]
    except (SelectorSyntaxError, NotImplementedError, TypeError):
        return []
    for tag in soup.find_all(LINK_SKIP_TAGS):
        tag.decompose()
    found: dict[str, dict] = {}
    for root in roots:
        for anchor in root.find_all("a", href=True):
            url = normalize_link(anchor["href"], base_url)
            if url is None or is_listing_self(url, base_url) or is_noise_link(urlsplit(url).netloc):
                continue
            # 同じ URL は最初の出現（本文中の表記）を残す。
            found.setdefault(url, {"url": url, "text": " ".join(anchor.get_text(" ").split())[:80]})
    return [found[url] for url in sorted(found)][:LINK_LIMIT]


def new_links(links: list[dict], previous: list | None) -> list[dict]:
    """前回の巡回で見ていないリンクだけを返す。

    旧台帳（links なし）は基準の取り直しだけ行い、全件を新規扱いしない。
    """
    if not isinstance(previous, list):
        return []
    known = set(previous)
    return [link for link in links if link["url"] not in known]


def groq_classify(api_key: str, source: dict, text: str) -> dict | None:
    """Groq（閃電）で候補を分類。失敗時は None（分類なしで続行）。"""
    prompt = (
        "あなたは日本のお得情報キュレーターです。次の公式ページ本文から、"
        "日本在住の個人が得できるキャンペーン・特典があれば最大3件抽出し、"
        "JSON配列のみで返してください。各要素: "
        '{"title_ja": str, "value_hint_jpy": int|null, "end_hint": str|null, '
        '"grade_hint": "S|A|B|C", "reason": str}。'
        "招待コード必須・法人限定・訪日客限定は除外。該当なしは []。"
        f"\nソース: {source['name']} ({source['url']})\n本文:\n{text[:6000]}"
    )
    body = json.dumps({
        "model": os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile"),
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.1,
        "max_tokens": 800,
    }).encode()
    req = urllib.request.Request(
        "https://api.groq.com/openai/v1/chat/completions",
        data=body,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read())
        choice = data["choices"][0]
        if choice.get("finish_reason") == "length":
            return None
        content = choice["message"]["content"]
        m = re.search(r"\[.*\]", content, re.S)
        return {"items": json.loads(m.group(0))} if m else None
    except Exception as e:  # 分類失敗で巡回全体を落とさない
        print(f"  groq classify failed for {source['id']}: {e}", file=sys.stderr)
        return None


# 一覧ページには複数の案件があるため、本文中の値は案件に紐付けずに比較する。
PAGE_FIELDS = {
    "金額・ポイント": re.compile(
        r"[￥¥]\s*\d+(?:,\d{3})*(?:\.\d{1,2})?"
        # 「￥1 万まで」は単位を含め、「￥600 千冊以上」の助数詞は除く。
        r"(?:\s*(?:[億万千]\s*)?円|\s*[億万千](?=\W|$|[ぁ-ん]|以上|以下|未満|相当|分|還元|割引|引き|税込|税別))?"
        r"|(?<!\d)\d[\d,]{0,15}(?:\.\d{1,2})?\s*[億万千]?(?:円|ポイント|pt)"
    ),
    "割合": re.compile(r"(?<!\d)\d{1,5}(?:\.\d{1,3})?\s*[%％]"),
    "日付": re.compile(r"(?:\d{4}年)?\d{1,2}月\d{1,2}日|(?:\d{4}[-/])?\d{1,2}[-/]\d{1,2}"),
}


def page_fields(text: str, signals: list[str], excluded: list[str]) -> dict:
    fields = {}
    for name, pattern in PAGE_FIELDS.items():
        fields[name] = list(dict.fromkeys(pattern.findall(text)))[:20]
    return {**fields, "deal_signals": signals, "exclude_signals": excluded}


def classified_fields(classification: dict) -> dict:
    # 返却順が変わっても別の案件同士を比較しない。
    fields = {}
    for item in classification.get("items", []):
        if not isinstance(item, dict) or not item.get("title_ja"):
            continue
        for key in ("value_hint_jpy", "end_hint", "grade_hint", "reason"):
            if isinstance(item.get(key), (str, int, float)):
                fields[f"{item['title_ja']} / {key}"] = item[key]
    return fields


def review_changes(prev: dict, entry: dict, classification: dict | None, text: str) -> dict:
    old = dict(prev.get("review_fields", {}))
    current = dict(entry["review_fields"])
    old_snippet = old.pop("snippet", None)
    snippet = current.pop("snippet")
    # 分類なし・失敗時は前回の分類を保持し、削除扱いにしない。
    if classification is not None:
        entry["classified_fields"] = classified_fields(classification)
        current.update(entry["classified_fields"])
        old.update(prev.get("classified_fields", {}))

    changes = []
    offset = None
    for field in dict.fromkeys([*current, *old]):
        before, after = old.get(field), current.get(field)
        if before == after:
            continue
        if isinstance(after, list):
            # 並び替えは無視し、追加・削除された値だけを示す。
            removed = [v for v in before or [] if v not in after]
            added = [v for v in after if v not in (before or [])]
            if not removed and not added:
                continue
            before, after = removed, added
            if added and offset is None:
                if field in PAGE_FIELDS:
                    # 部分一致（12,000円の中の2,000円）ではなく抽出時と同じ位置を使う。
                    offset = next(match.start() for match in PAGE_FIELDS[field].finditer(text)
                                  if match.group() == added[0])
                else:
                    offset = text.index(added[0])
        changes.append({"field": field, "old": before, "new": after})

    if offset is None:
        for change in changes:
            title, sep, _ = change["field"].partition(" / ")
            if sep and title in text:
                offset = text.index(title)
                break
    if not changes and old_snippet != snippet:
        changes.append({"field": "snippet", "old": old_snippet, "new": snippet})
        # 共通の冒頭が長い場合も変更箇所の近くを引用する。
        offset = len(os.path.commonprefix([old_snippet or "", snippet]))
    elif offset is None:
        offset = text.find(next(iter(current["deal_signals"]), ""))
    start = max(0, min(offset - 45, len(text) - 140))
    return {
        "previous_available": "review_fields" in prev,
        "field_diff": changes,
        "quote": text[start:start + 140],
    }


def inline(value) -> str:
    if isinstance(value, list):
        value = "、".join(value)
    if value is None or value == "":
        return "なし"
    # 公式本文と分類結果は Markdown として解釈させない。
    content = " ".join(str(value).split())
    longest = max((len(run) for run in re.findall(r"`+", content)), default=0)
    fence = "`" * (longest + 1)
    return f"{fence} {content} {fence}"


def candidate_body(candidate: dict, budget: int) -> str:
    links = candidate.get("new_links", [])
    lines = [
        f"### {candidate['source_name']}（{candidate['category']}）",
        f"- 公式URL: <{candidate['url']}>",
        f"- キー引用文: {inline(candidate['quote'])}",
    ]
    if candidate["exclude_signals"]:
        lines.append(f"- ⚠️ 除外シグナル: {', '.join(candidate['exclude_signals'])}")
    if not candidate["previous_available"]:
        lines.append("- 前回値なし（初回取得・旧台帳）")
    if not candidate["field_diff"]:
        lines.append("- 抽出フィールドに差分なし（一覧ページのリンク追加のみ）" if links
                     else "- 抽出フィールドに差分なし（本文ハッシュのみ変化）")
    for change in candidate["field_diff"]:
        old = inline(change["old"]) if candidate["previous_available"] else "前回値なし"
        row = f"- {inline(change['field'])}: {old} → {inline(change['new'])}"
        if len("\n".join(lines)) + len(row) > budget - 60:
            lines.append("- 差分の続きは data/patrol-candidates.json を参照")
            break
        lines.append(row)
    for link in links:
        row = f"- 新規リンク: <{link['url']}>"
        if link["text"]:
            row += f" {inline(link['text'])}"
        if len("\n".join(lines)) + len(row) > budget - 60:
            lines.append("- 新規リンクの続きは data/patrol-candidates.json を参照")
            break
        lines.append(row)
    return "\n".join(lines)


def pr_body(d: dict, state: dict) -> str:
    lines = [
        "## 巡回結果（AI 提案・要審査）",
        "",
        f"- 生成: {d['generated_at']} / モード: {d['mode']}",
        f"- チェック: {d['sources_checked']}/{d['sources_total']} ソース、変化 {d['changed']} 件、エラー {len(d['errors'])} 件",
        "- 巡回状態を更新します。候補がある場合は審査後に別途 deal 化します。",
    ]
    promoted = (d.get("seasonal") or {}).get("promoted_sources") or []
    if promoted:
        lines.append(f"- 季節イベントの窗口期内: {', '.join(promoted)} を hot 巡回に昇格")
    lines.append("")
    for source_id, entry in state.items():
        failures = entry.get("consecutive_failures", 0)
        if failures >= 2:
            lines.append(f"- {source_id} は {failures} 回連続失敗（HTTP {entry['status']}、最終成功 {entry['last_success_at'] or 'なし'}）")
    if d["candidates"]:
        lines.append("差分は旧値 → 新値の順です。一覧の数値・日付は種類ごとに先頭20件を比較し、増減分のみ表示します。")
    if any(candidate.get("new_links") for candidate in d["candidates"]):
        lines.append("一覧ページから出るリンクのうち前回の巡回で見ていないものを「新規リンク」として示します（特設ページの候補、本文が同じでも検知します）。")
    # GitHub の本文上限（65,536文字）内で全候補の証拠を優先する。
    budget = (64000 - len("\n".join(lines))) // max(1, len(d["candidates"]))
    for candidate in d["candidates"]:
        lines.extend(["", candidate_body(candidate, budget)])
    return "\n".join(lines)


def select_targets(sources: list[dict], tier: str, now: datetime,
                   promoted: set[str], force_all: bool = False) -> list[dict]:
    """分層巡回の対象を選ぶ。季節イベントの窗口期は hot へ昇格させるだけ。"""
    if force_all:
        return sources
    hot = [s for s in sources if seasonal.effective_frequency(s, promoted) == "hot"]
    if tier == "hot":
        return hot
    # daily tier は hot + daily（weekly は月曜のみ）。昇格した weekly は毎日巡回する。
    return [
        s for s in sources
        if seasonal.effective_frequency(s, promoted) != "weekly" or now.weekday() == 0
    ]


def main() -> int:
    started = time.time()
    now = datetime.now(JST)
    sources = yaml.safe_load(SOURCES.read_text(encoding="utf-8"))["sources"]
    state = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    api_key = os.environ.get("GROQ_API_KEY", "").strip()

    # 分層巡回: PATROL_TIER=hot は hot ソースのみ（毎時）、daily は主時段に
    # hot+daily（weekly は月曜のみ）。手動実行 PATROL_FORCE_ALL=1 で全件。
    # 季節イベントの窗口期内は、そのイベントが指定するソースを hot に昇格する。
    force_all = os.environ.get("PATROL_FORCE_ALL") == "1"
    tier = os.environ.get("PATROL_TIER", "daily")
    calendar = seasonal.load_calendar(CALENDAR)["events"]
    promoted = seasonal.promoted_source_ids(calendar, now)
    active_event_ids = [e["id"] for e in seasonal.active_events(calendar, now)]
    targets = select_targets(sources, tier, now, promoted, force_all)
    if promoted:
        print(f"seasonal: {'、'.join(active_event_ids)} -> hot 昇格 {len(promoted)} 件")

    candidates, errors = [], []
    for s in targets:
        prev = state.get(s["id"], {})
        status, page = fetch(s["url"])
        checked_at = datetime.now(JST).isoformat()
        # 旧台帳には成功時のレコードだけがある。
        entry = state[s["id"]] = {
            **prev,
            "status": status,
            "checked_at": checked_at,
            "last_success_at": prev.get("last_success_at", prev.get("checked_at")),
            "last_changed_at": prev.get("last_changed_at"),
        }
        selector = s.get("content_selector")
        text = ""
        if 200 <= status < 300 and page:
            try:
                text = extract_text(page, selector)
            except (SelectorSyntaxError, NotImplementedError, TypeError) as exc:
                print(f"Invalid content_selector for {s['id']}: {exc}", file=sys.stderr)
        if not text:
            entry["consecutive_failures"] = prev.get("consecutive_failures", 0) + 1
            errors.append({"id": s["id"], "url": s["url"], "status": status})
            print(f"NG {status} {s['id']} failures={entry['consecutive_failures']}")
            continue
        digest = text_hash(text)
        changed = prev.get("hash") != digest
        # セレクタ導入時、旧方式でも同一ページならハッシュだけ移行する。
        if changed and selector and prev.get("hash") and not prev.get("content_selector"):
            changed = prev["hash"] != text_hash(extract_text(page))
        # 本文が同じでもリンクは差し替わるため、毎回リンク集合を比べる。
        links = outbound_links(page, s["url"], selector)
        added_links = new_links(links, prev.get("links"))
        entry.update({
            "hash": digest,
            "content_selector": selector,
            "links": [link["url"] for link in links],
            "last_success_at": checked_at,
            "consecutive_failures": 0,
            "text_len": len(text),
        })
        print(f"{'CHANGED' if changed else 'same   '} {status} {s['id']} len={len(text)} links={len(links)} new={len(added_links)}")
        previous = prev.get("review_fields")
        if not changed and previous is not None and not added_links:
            continue
        excluded = [k for k in EXCLUDE_KEYWORDS if k in text]
        signals = [k for k in DEAL_KEYWORDS if k in text]
        fields = page_fields(text, signals, excluded)
        entry["review_fields"] = {**fields, "snippet": text[:500]}
        if not changed and not added_links:
            continue
        # 降噪: お得シグナルも新規リンクもない本文変化（プレス・規約・
        # レイアウト変更等）は候補に出さない。状態だけ更新する。
        # 初回（ベースライン確立）は従来どおり候補に出す。
        if not signals and not excluded and not added_links and "hash" in prev:
            print(f"quiet  {s['id']} no deal signals, candidate suppressed")
            continue
        entry["last_changed_at"] = checked_at
        cand = {
            "source_id": s["id"],
            "source_name": s["name"],
            "url": s["url"],
            "category": s["category"],
            "first_seen": "hash" not in prev,
            "exclude_signals": excluded,
            "deal_signals": signals,
            "snippet": text[:500],
            "classification": None,
            "new_links": added_links,
        }
        if api_key and not excluded:
            cand["classification"] = groq_classify(api_key, s, text)
        cand.update(review_changes(prev, entry, cand["classification"], text))
        candidates.append(cand)

    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
    payload = {
        "generated_at": now.isoformat(),
        "mode": "groq" if api_key else "no-key",
        "sources_total": len(sources),
        "sources_checked": len(targets),
        "changed": len(candidates),
        "errors": errors,
        "seasonal": {
            "active_event_ids": active_event_ids,
            "promoted_sources": sorted(promoted),
        },
        "candidates": candidates,
    }
    CANDIDATES.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print(
        f"done: checked={len(targets)}/{len(sources)} changed={len(candidates)} "
        f"errors={len(errors)} mode={payload['mode']} elapsed={time.time()-started:.1f}s"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
