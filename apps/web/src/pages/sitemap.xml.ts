import type { APIRoute } from "astro";
import { dealUrl, effectiveStatus, getDeals, getGuides, guideUrl } from "../lib/data";

export const GET: APIRoute = ({ site }) => {
  const paths = [
    "/",
    "/deals/",
    "/guides/",
    "/calendar/",
    "/mcp/",
    "/privacy/",
    ...getDeals()
      .filter((deal) => effectiveStatus(deal) !== "expired")
      .map(dealUrl),
    ...getGuides()
      .filter(({ guide }) => guide.noindex !== true)
      .map(({ guide }) => guideUrl(guide)),
  ];
  const entries = paths.map((path) => {
    const loc = new URL(path, site).href.replace(/&/g, "&amp;");
    return `  <url><loc>${loc}</loc></url>`;
  });
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</urlset>
`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } },
  );
};
