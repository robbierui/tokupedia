# トクペディア (Tokupedia)

日本在住者向けの「お得情報 + くらしの攻略」オープンソースプロジェクト。

- **お得情報**：期限のあるキャンペーン・特典・セール情報を、対象条件・注意点・確認日つきで整理し、データとして整備
- **攻略ガイド**：店舗別決済の選び方、キャッシュレスのチャージ路線図、ポイント交換路線図、カードの年会費無料条件など、いつでも使える定番コンテンツ
- **カレンダー**：締切・権利確定日・ポイント失効に加え、初売り・楽天スーパーSALEなどの季節イベント（開催期間）を一覧

> Tokupedia is an open-source collection of limited-time deals and evergreen guides for people living in Japan. Each deal lists eligibility conditions, notes, and verification dates, prioritizing official sources. There are no ads or affiliate links. Content is in Japanese. Code: MIT / Data & content: CC BY 4.0.

## 方針

- 日本在住・日本語話者向け（住民前提：銀行口座・クレジットカード・スマホ・マイナンバー等）
- 公式ソース優先。未確認情報は明示し、期限切れは削除せずアーカイブ（`expired` は終了日から自動判定）
- 未確認（`verification_status: pending`）は「速報」としてお得情報の一覧にだけ表示し、注目の厳選・ランキング・RSS・JSON API・サイトマップ・検索からは外す。`verification_due_at`（確認期限）を過ぎると自動で速報から外れる。金融・クレジットカード系（`category: money`、タグ `クレジットカード`）は速報の対象外
- 広告・アフィリエイトなし。純粋なオープンソース
- 現在は管理者と AI による投稿のみ。手順が固まったらコミュニティ PR を開放予定

## カテゴリ

ポイ活・ポイント / お金 / 通信・インフラ / 買い物・外食 / 旅行・レジャー / 行政・自治体 / 車 / 住まい / サブスク・エンタメ / 子育て・教育 / ペット

## 季節イベントカレンダー

初売り・楽天スーパーSALE・Amazonセール・ふるさと納税の駆け込みなど、毎年決まった時期に集中する商戦を
`data/events_calendar.yml` の `window`（開催期間＝開始日〜終了日、JST・終了日を含む）で定義しています。

- 開催期間内は `tools/patrol.py` が `sources` に並べた公式ソースを hot（毎時巡回）へ自動昇格します。
  `data/sources.yaml` の `frequency` は書き換えないので、開催期間を外れると元の頻度に戻ります。
- 開催前は `lead_days` 日前から「予告期間」として扱い、サイトのカレンダーに予定として表示します。
- 予告 deal の下書きは `data/deals-drafts/` に `status: draft` で置きます。サイトにも静的 API にも出ず、
  人間が公式発表を確認して `data/deals/` へ移したときに初めて公開されます（自動作成・自動公開はしません）。
- 日程が未発表のイベントは `certainty: estimated` とし、公式発表後に `window` を確定値へ更新します。

追加・更新は `data/events_calendar.yml` を編集して `python3 tools/validate.py` で検証します
（`sources` は `data/sources.yaml` の id、`draft_ids` は `data/deals-drafts/` の id と突き合わせます）。

## AIアシスタント向けAPI

人間向けサイトに加え、AIアシスタントがそのまま読める静的APIも公開しています。
デプロイのたびに生成される静的ファイルなので、認証なしでそのまま取得できます。

| エンドポイント | 内容 |
| --- | --- |
| `/api/deals.json` | 生成時点で有効かつ確認済みのお得情報の全フィールド + `effective_status`、`is_expired`、`days_left`、`url`（未確認の速報は含まない） |
| `/api/guides.json` | 攻略ガイドのメタデータ + `url`（本文は含まず、概要つき） |
| `/api/calendar.ics` | 締切・終了日の iCalendar（カレンダーアプリ取り込み用） |
| `/rss.xml` | お得情報 + 攻略ガイドの更新順 RSS 2.0 |
| `/llms.txt` | AIアシスタント向け案内（フィールドの意味、対象条件の照合方法、利用時の礼儀） |

対象条件は `eligibility_structured`（対象地域・新規限定かどうか・必要なカードや手続き・世帯条件）として
データとして整備しているため、AIアシスタントは利用者の状況に合う情報だけを選んで提案できます。
MCP サーバーも公開済みです：`https://tokupedia-mcp.ruihao.workers.dev/mcp`
（Streamable HTTP、認証なし・読み取り専用。ツールは `search_deals` / `match_profile` /
`get_guide` / `upcoming_deadlines`。使い方はサイトの `/mcp/` ページと `skills/tokupedia/` を参照）

## 構成

```
packages/core/          スキーマ・型・カテゴリ定義と loaders（web/app/API 共用、データ読み込みの唯一の入口）
data/deals/             お得情報（YAML、1件1ファイル）
data/events_calendar.yml 季節イベント（開催期間）の定義
data/deals-drafts/      予告 deal の下書き（status: draft、サイト非公開）
content/guides/         攻略ガイド（Markdown + frontmatter）
CHANGELOG.md            更新履歴（/changelog/ ページの内容源、ビルド時に読み込み）
apps/web/               静的サイト（Astro、実装済み：3チャンネル + 検索 + お気に入り + PWA + 静的API）
tools/                  検証スクリプト
```

## ローカル開発

Node.js 20 以上（推奨: 24）が必要です。

```bash
npm install       # ワークスペース全体の依存関係をインストール
npm run dev       # 開発サーバー（apps/web）
npm run build     # 静的サイトをビルドし、検索索引も生成（apps/web/dist/）
npm run validate  # データ検証（tools/validate.py）
```

### サイトマップの掲載対象

`npm run build` の後に `python3 tools/check_sitemap.py` を実行すると、`sitemap.xml` が
公開中のお得情報と `noindex` でないガイドだけを含むかを検証します。期限切れのお得情報や
`noindex` のガイドが混ざっていれば失敗します。CI の `validate` ワークフロー（`sitemap`
ジョブ）でも同じ検証を実行します。

### ガイドの「要確認」件数

`python3 tools/count_guide_checks.py` で `content/guides/*.md` 全文の「要確認」を出現回数で集計します。
`--base-dir <比較元のリポジトリのパス>` を付けるとガイド別の差分も表示します。

PR の validate サマリにはベースとマージ後の件数が並び、増加したガイドごとに警告が出ます。
既定は警告のみです。合計の上限を設けるには GitHub Actions のリポジトリ変数
`GUIDE_CHECK_MAX` に非負整数を設定します。全件解消後に `0` にすると、1件以上で
`guide-checks` が失敗します。ローカルでは `--max-count 0` で同じ判定を試せます。

## 更新履歴

主な変更は [CHANGELOG.md](CHANGELOG.md) に日付降順でまとめています（サイト内では
[更新履歴ページ](https://tokupedia.pages.dev/changelog/) として同じ内容を公開）。
履歴の更新は `CHANGELOG.md` だけを編集してください。サイトのページはビルド時に
`CHANGELOG.md` を読んで生成するため、二重管理はありません。

## ライセンス

- コード: MIT（`LICENSE`）
- データ・コンテンツ: CC BY 4.0（`LICENSE-DATA`）。利用時は「出典: トクペディア」とリンクの表記をお願いします
