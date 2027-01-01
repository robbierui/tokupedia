# 予告 deal の下書き置き場（`data/deals-drafts/`）

季節イベント（`data/events_calendar.yml`）の開催期間に合わせて先に用意しておく
「予告 deal」の下書きを置く場所です。ここに置いたファイルは **サイトにも静的 API にも出ません**
（`packages/core/src/loaders.ts` は `data/deals/` だけを読みます）。

## ルール

- `status: draft` 固定。`draft` はこのディレクトリでだけ使える（`data/deals/` では検証エラー）
- `event_id` で対象の季節イベントを指す（任意。指定する場合は `events_calendar.yml` に存在すること）
- スキーマは公開 deal と同じ（`packages/core/src/types.ts`）。`schema_version: 1`
- 日程が未発表なら `certainty: estimated`、`verification_status: pending`、`verified_at` は空のまま
- 金額は創作しない。分からない値は `null`（`value_min_jpy` / `value_max_jpy` / `required_spend_jpy`）
- 見出しに「予告・未確認」と入れ、公式ソースの URL を必ず添える

## 公開までの流れ（人間の確認が必須）

1. 公式発表を確認し、日時・金額・条件・`source_urls` を実際の値に直す
2. `verification_status: verified`、`verified_at`（確認日 JST）、`verified_by` を入れる
3. `status` を `active` に変える
4. `git mv data/deals-drafts/<file>.yaml data/deals/<file>.yaml` で移動する
5. `python3 tools/validate.py` と `npm run build` を通す

自動作成・自動公開はしません（`tools/patrol.py` が昇格するのは *巡回頻度* だけです）。
期限切れの下書きは削除せず、そのまま残して次回分の雛形にします。
