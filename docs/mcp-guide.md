# トクペディア MCP 接続ガイド

パーソナルAIアシスタント（Muse、ChatGPT、その他 MCP 対応クライアント）から、トクペディアのお得情報と攻略ガイドを検索するための接続ガイドです。

- エンドポイント: `https://tokupedia-mcp.ruihao.workers.dev/mcp`
- 方式: Streamable HTTP、認証不要、読み取り専用
- 個人情報は受け取りません。マッチングは大まかな属性タグのみで行い、自由文は受け付けません
- Web 版: https://tokupedia.pages.dev/mcp/

## クライアント設定例

### Claude Code / Claude Desktop（リモート MCP 対応クライアント）

```bash
claude mcp add --transport http tokupedia https://tokupedia-mcp.ruihao.workers.dev/mcp
```

JSON 設定形式のクライアントでは次のように書きます。

```json
{
  "mcpServers": {
    "tokupedia": {
      "type": "http",
      "url": "https://tokupedia-mcp.ruihao.workers.dev/mcp"
    }
  }
}
```

### ChatGPT（開発者モード / コネクタ）

設定のコネクタ追加で、MCP サーバー URL に上記エンドポイントを指定します。認証は「なし」を選択してください。

### MCP 非対応アシスタント

静的 JSON を直接読めます。

- `https://tokupedia.pages.dev/api/deals.json` — お得情報（全フィールド）
- `https://tokupedia.pages.dev/api/guides.json` — 攻略ガイド一覧
- `https://tokupedia.pages.dev/api/guides/{slug}.json` — ガイド本文
- `https://tokupedia.pages.dev/llms.txt` — フィールド説明とマッチング規則

## ツール（4つ、すべて読み取り専用）

| ツール | 用途 | 主な引数 |
| --- | --- | --- |
| `search_deals` | 開催中・未期限切れのお得情報を検索 | `query`（キーワード、日本語可）、`category`、`grade`、`limit`（最大20） |
| `match_profile` | 大まかな属性タグでマッチング | `tags`（最大10）、`limit`（最大20） |
| `get_guide` | 攻略ガイド本文を取得 | `slug` |
| `upcoming_deadlines` | 直近の締切一覧 | `days`（最大60） |

各 deal には確認日（`verified_at`）、申込条件（`eligibility`）、公式ソース（`source_urls`）が付きます。申し込み前に必ず公式ページで最新条件を確認してください。

## マッチング規則（match_profile）

送れるタグは次の語彙だけです。氏名・住所・収入などの個人情報は送らないでください。

- 興味: `interest:points` / `money` / `telecom-infra` / `shopping-food` / `travel-leisure` / `government` / `car` / `housing` / `subscription` / `parenting-education` / `pet`
- 世帯: `household:has_child` / `has_pet` / `has_car` / `homeowner` / `renter`
- 可能・保有: `can:mnp`、`has:mynumber-card` / `credit-card` / `rakuten-account` / `paypay-account`

重要な原則:

- **未知 ≠ 不適合**。分からない属性はタグを送らないでください。送られなかった属性は「条件に合わない」とは判定されません
- マッチ度（`match_score`）は申込資格の判定ではありません。`new_customer_only: true` の案件は既存客には使えません
- `certainty: lottery` は抽選、`estimated` は条件次第です。金額を創作しないでください

アシスタント向けの詳しい運用ルールは `skills/tokupedia/SKILL.md` にあります。

## 出典

データは CC BY 4.0 です。転載・提示時は「トクペディア」出典と確認日を残してください。コードは MIT ライセンスです。

---

## English summary

Tokupedia (トクペディア) is a read-only MCP server offering money-saving deals and evergreen life guides for residents of Japan, reachable via JSON-RPC 2.0 POST to `https://tokupedia-mcp.ruihao.workers.dev/mcp` (Streamable HTTP, no auth). It exposes four tools: `search_deals` for finding active, unexpired deals with verification timestamps and eligibility conditions; `match_profile` for ranking deals against coarse, enum-based profile tags (no names, addresses, account numbers, or free-text personal data; a match score never establishes eligibility); `get_guide` for retrieving a full Markdown guide by slug; and `upcoming_deadlines` for application deadlines and end dates in the near term. Every deal carries a verified date, eligibility conditions, and official source URLs — always show the conditions and confirm them at the official source. Data is CC BY 4.0; please keep attribution and the verified date when quoting.
