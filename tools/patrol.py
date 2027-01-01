#!/usr/bin/env python3
"""トクペディア巡回 MVP。

公式ソース白名单（data/sources.yaml）を抓取し、前回ハッシュ
（data/patrol-state.json）と比較して変化のあったページを候補として
data/patrol-candidates.json に出力する。

安全境界:
- verified_at は書かない。data/deals/ は一切変更しない。
- 候補はあくまで「変化の通知」。deal 化は人間（Miki）の審査を経る。
- GROQ_API_KEY がある場合のみ Groq で分類・要約を付ける。無ければ変化一覧のみ。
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

import yaml
from bs4 import BeautifulSoup
from soupsieve import SelectorSyntaxError

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "data" / "sources.yaml"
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


class TextExtractor(HTMLParser):
    SKIP = {"script", "style", "noscript", "svg", "header", "footer", "nav"}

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
        content = data["choices"][0]["message"]["content"]
        m = re.search(r"\[.*\]", content, re.S)
        return {"items": json.loads(m.group(0)) if m else []}
    except Exception as e:  # 分類失敗で巡回全体を落とさない
        print(f"  groq classify failed for {source['id']}: {e}", file=sys.stderr)
        return None


def main() -> int:
    started = time.time()
    now = datetime.now(JST)
    sources = yaml.safe_load(SOURCES.read_text(encoding="utf-8"))["sources"]
    state = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    api_key = os.environ.get("GROQ_API_KEY", "").strip()

    # weekly ソースは月曜のみ（手動実行 PATROL_FORCE_ALL=1 で全件）
    force_all = os.environ.get("PATROL_FORCE_ALL") == "1"
    targets = [
        s for s in sources
        if force_all or s.get("frequency") != "weekly" or now.weekday() == 0
    ]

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
        entry.update({
            "hash": digest,
            "content_selector": selector,
            "last_success_at": checked_at,
            "consecutive_failures": 0,
            "text_len": len(text),
        })
        print(f"{'CHANGED' if changed else 'same   '} {status} {s['id']} len={len(text)}")
        if not changed:
            continue
        entry["last_changed_at"] = checked_at
        excluded = [k for k in EXCLUDE_KEYWORDS if k in text]
        signals = [k for k in DEAL_KEYWORDS if k in text]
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
        }
        if api_key and not excluded:
            cand["classification"] = groq_classify(api_key, s, text)
        candidates.append(cand)

    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
    payload = {
        "generated_at": now.isoformat(),
        "mode": "groq" if api_key else "no-key",
        "sources_total": len(sources),
        "sources_checked": len(targets),
        "changed": len(candidates),
        "errors": errors,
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
