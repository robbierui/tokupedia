import type { APIRoute } from "astro";
import {
  SITE_URL,
  categoryLabel,
  dealUrl,
  getDeals,
  getGuides,
  guideUrl,
} from "../lib/data";

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface Item {
  title: string;
  link: string;
  description: string;
  category: string;
  updated: string;
  guid: string;
}

export const GET: APIRoute = () => {
  const items: Item[] = [
    ...getDeals().map((d) => ({
      title: d.title_ja,
      link: `${SITE_URL}${dealUrl(d)}`,
      description: d.summary_ja,
      category: categoryLabel(d.category),
      updated: d.updated_at || d.verified_at || "",
      guid: d.id,
    })),
    ...getGuides().map((doc) => ({
      title: doc.guide.title_ja,
      link: `${SITE_URL}${guideUrl(doc.guide)}`,
      description: doc.guide.summary_ja,
      category: categoryLabel(doc.guide.category),
      updated: doc.guide.updated_at || doc.guide.verified_at || "",
      guid: doc.guide.id,
    })),
  ].sort(
    (a, b) => new Date(b.updated).getTime() - new Date(a.updated).getTime(),
  );

  const itemXml = items
    .map((item) => {
      const date = new Date(item.updated);
      const pubDate = Number.isNaN(date.getTime())
        ? ""
        : `\n      <pubDate>${date.toUTCString()}</pubDate>`;
      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="false">${escapeXml(item.guid)}</guid>
      <description>${escapeXml(item.description)}</description>
      <category>${escapeXml(item.category)}</category>${pubDate}
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>トクペディア</title>
    <link>${SITE_URL}/</link>
    <description>日本在住者向けお得情報とくらしの攻略ガイド。広告・アフィリエイトなし、公式ソースと確認日つき。</description>
    <language>ja</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${itemXml}
  </channel>
</rss>
`;
  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
};
