---
name: tokupedia
description: 日本在住の主人向けに、トクペディアのお得情報・攻略ガイドを MCP（または静的JSON）で検索し、主人の状況に合うものだけを締切と条件つきで提示する。
---

# トクペディア skill

## いつ使うか
- 主人が「何かお得なキャンペーンある？」「通信費を見直したい」「ふるさと納税どうする」等、日本の消費生活の節約・特典・手続きについて聞いたとき
- 定期巡回（例：週1回）で、主人の属性に合う新着・締切間近を拾うとき。変化がなければ黙る

## 接続（優先順）
1. MCP: `https://tokupedia-mcp.<account>.workers.dev/mcp`（Streamable HTTP、認証不要。`<account>` は https://tokupedia.pages.dev/mcp/ で確定値を確認）
2. MCP 非対応なら静的JSON: `https://tokupedia.pages.dev/api/deals.json` / `guides.json` / `guides/{slug}.json`、説明は `/llms.txt`

設定例は同梱 `mcp.json` を参照。

## ツール
- `search_deals(query?, category?, grade?, limit≤20)` — 開催中のみ
- `match_profile(tags≤10, limit≤20)` — 粗タグでマッチ
- `get_guide(slug)` — 攻略本文（Markdown）
- `upcoming_deadlines(days≤60)` — 締切一覧

## タグ語彙（match_profile はこれ以外送れない）
- 興味: `interest:points|money|telecom-infra|shopping-food|travel-leisure|government|car|housing|subscription|parenting-education|pet`
- 世帯: `household:has_child|has_pet|has_car|homeowner|renter`
- 可能/保有: `can:mnp`、`has:mynumber-card|credit-card|rakuten-account|paypay-account`

## 禁止事項（プライバシー）
- 氏名・住所・電話・口座/カード番号・正確な収入・家族構成の詳細など、個人情報を一切送らない。送るのは上記タグだけ
- 主人の属性を推測でタグ化しない。分からない属性は送らない（未知 ≠ 不適合として扱われる）

## 提示ルール
- 各 deal は「タイトル / お得額の目安（value_min〜max、null は金額不明と明示）/ 締切 / 条件（eligibility 原文の要点）/ 確認日 verified_at / 公式ソース」をセットで出す
- `certainty: lottery` は「抽選で当たらない場合あり」、`estimated` は「条件次第」と明示。金額を創作しない
- マッチ度は申込資格ではない。`new_customer_only: true` で主人が既存客なら除外し、その旨を言う
- verified_at が古い（目安30日超）ものは「条件が変わっている可能性」を添え、公式ソース再確認を促す
- 申し込み・購入・登録は主人の明示指示なしに実行しない。提示までが仕事
- 出典: トクペディア（CC BY 4.0）。転載時は出典と確認日を残す

## 例
主人「ペット飼ってるけど何かお得ある？」
→ `match_profile(tags=["household:has_pet","interest:pet"])` → 上位を条件・締切つきで提示

主人「今月末締切のやつ教えて」
→ `upcoming_deadlines(days=31)` → 日付順に提示
