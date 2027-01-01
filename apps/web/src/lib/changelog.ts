/**
 * 更新履歴ページの内容源。リポジトリ直下の CHANGELOG.md をビルド時に読むので、
 * 履歴の更新は CHANGELOG.md の1か所だけを編集すればよい（二重管理しない）。
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findRepoRoot } from "@tokupedia/core";

export interface ChangelogEntry {
  /** 見出しの日付（YYYY-MM-DD） */
  date: string;
  /** ページ内アンカー */
  anchor: string;
  /** 日付見出しより下の本文（Markdown） */
  body: string;
}

export interface Changelog {
  intro: string;
  entries: ChangelogEntry[];
}

export function loadChangelog(): Changelog {
  const path = join(findRepoRoot(), "CHANGELOG.md");
  // テスト用の隔離データルート等、CHANGELOG.md が無い環境では空で返す。
  if (!existsSync(path)) return { intro: "", entries: [] };
  const text = readFileSync(path, "utf-8");
  const withoutTitle = text.replace(/^\s*#\s+.*\r?\n/, "");
  const [intro, ...sections] = withoutTitle.split(/^##\s+/m);
  return {
    intro: intro.trim(),
    entries: sections.map((section) => {
      const [heading, ...rest] = section.split(/\r?\n/);
      const date = heading.trim();
      return { date, anchor: `date-${date}`, body: rest.join("\n").trim() };
    }),
  };
}
