# コントリビューション

現在は管理者と AI 巡回による投稿のみで運用しています。
コミュニティ PR は、スキーマと検証の手順が固まった後に開放予定です。

## ルール（将来の投稿者向けに先行公開）

- 公式ソース URL を必ず添える。未確認情報は `verified_at` を空にせず「未確認」と明示する
- 期限切れ情報は削除しない（`expired` は終了日から自動判定されるため、`status` には書かない）
- 違法な転売、規約違反の多重取得、他人の個人情報提出を伴う内容は掲載しない
- アフィリエイトリンク禁止
- 季節イベントの開催期間（開催期間）は `data/events_calendar.yml`、予告 deal の下書きは `data/deals-drafts/`（`status: draft` 固定）に置く。
  下書きは `data/deals/` へ移して `status` を `active` にし、`event_id` を削除して `verified_at` を入れてから公開する。
- 未確認のまま出す場合は `verification_status: pending` と `verification_due_at`（確認期限、`+09:00` 付き）を必ず書く。pending は「速報」欄にだけ出て、`verification_due_at` を過ぎると自動で消える
  - pending に `grade: S` / `grade: A` は付けない（速報にランクは出さない。CI でエラー）
  - `category: money` とタグ `クレジットカード` は速報の対象外（金融・カード情報は確認後に通常掲載する）
- deal の `tags` は[タグ詞表](packages/core/src/deal-tags.json)の `canonical` から選び、ブランド名は `merchant` に記載する。ガイドのタグは対象外。
  - 登録済みの別名（`aliases`）は読み込み時に標準語に変換し、重複を除く。未登録のタグは CI でエラーになる。
  - `legacyById` は既存原本の移行専用。指定 ID でのみ旧タグを置換し、`null` は提供元と重複するため除外する。新規投稿には使わない。
