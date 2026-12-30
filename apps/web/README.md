# apps/web

トクペディアの静的サイト（Astro）。お得情報 / 攻略ガイド / カレンダーの3チャンネル構成に、
検索（Pagefind）・お気に入り（localStorage）・PWA・静的API（JSON / ICS / RSS / llms.txt）を備えます。

データは `@tokupedia/core` の loaders 経由でのみ読みます（`data/` や `content/` へのパスを直接組み立てない）。

```bash
# リポジトリルートで
npm install
npm run dev     # 開発サーバー
npm run build   # astro build + pagefind 索引生成（dist/）
```
