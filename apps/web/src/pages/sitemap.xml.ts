import type { APIRoute } from "astro";
import { SITE_URL, dealUrl, getDeals, getGuides, guideUrl } from "../lib/data";

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(iso?: string | null): string | null {
  if (!iso) return null;
  const match = iso.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

interface SitemapUrl {
  loc: string;
  lastmod?: string | null;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

export const GET: APIRoute = () => {
  const staticPages: SitemapUrl[] = [
    { loc: `${SITE_URL}/`, changefreq: "daily", priority: "1.0" },
    { loc: `${SITE_URL}/deals/`, changefreq: "daily", priority: "0.9" },
    { loc: `${SITE_URL}/guides/`, changefreq: "weekly", priority: "0.9" },
    { loc: `${SITE_URL}/calendar/`, changefreq: "daily", priority: "0.8" },
    { loc: `${SITE_URL}/mcp/`, changefreq: "monthly", priority: "0.5" },
    { loc: `${SITE_URL}/privacy/`, changefreq: "monthly", priority: "0.3" },
  ];

  const deals: SitemapUrl[] = getDeals().map((d) => ({
    loc: `${SITE_URL}${dealUrl(d)}`,
    lastmod: formatDate(d.updated_at || d.verified_at || d.created_at),
    changefreq: "daily" as const,
    priority: "0.8",
  }));

  // noindexのguideはsitemapから除外、既存frontmatter noindex判定を流用
  const guides: SitemapUrl[] = getGuides()
    .filter((doc) => doc.guide.noindex !== true)
    .map((doc) => ({
      loc: `${SITE_URL}${guideUrl(doc.guide)}`,
      lastmod: formatDate(
        doc.guide.updated_at || doc.guide.verified_at || doc.guide.created_at,
      ),
      changefreq: "weekly" as const,
      priority: "0.8",
    }));

  const urls = [...staticPages, ...deals, ...guides];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ""}${
      u.changefreq ? `\n    <changefreq>${u.changefreq}</changefreq>` : ""
    }${u.priority ? `\n    <priority>${u.priority}</priority>` : ""}
  </url>`,
  )
  .join("\n")}
</urlset>
`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
};
