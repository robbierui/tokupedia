# トクペディア (Tokupedia)

日本在住者向けの「お得情報 + くらしの攻略」オープンソースプロジェクト。

- **お得情報**：期限のあるキャンペーン・特典・セール情報を、資格条件・注意点・確認日つきで構造化
- **攻略ガイド**：決済手段の選び方、チャージ路線図、ポイント交換など、長く使える常青コンテンツ
- **カレンダー**：締切・権利確定日・ポイント失効を一覧

> Tokupedia is an open-source collection of money-saving deals and evergreen guides for people living in Japan. Content is in Japanese. Code: MIT / Data: CC BY 4.0.

## 方針

- 日本在住・日本語話者向け（住民前提：銀行口座・クレジットカード・スマホ・マイナンバー等）
- 公式ソース優先。未確認情報は明示し、期限切れは削除せずアーカイブ
- 広告・アフィリエイトなし。純粋なオープンソース
- 現在はメンテナーと AI による投稿のみ。流程が固まったらコミュニティ PR を開放予定

## カテゴリ

ポイ活・ポイント / お金 / 通信・インフラ / 買い物・外食 / 旅行・レジャー / 行政・自治体 / 車 / 住まい / サブスク・エンタメ / 子育て・教育 / ペット

## 構成

```
packages/core/   スキーマ・型・カテゴリ定義（web/app 共用）
data/deals/      お得情報（YAML、1件1ファイル）
content/guides/  攻略ガイド（Markdown + frontmatter）
apps/web/        静的サイト（Astro、Phase 1）
tools/           検証スクリプト
```

## ライセンス

- コード: MIT（`LICENSE`）
- データ・コンテンツ: CC BY 4.0（`LICENSE-DATA`）
