import type { APIRoute } from "astro";
import { getGuides, guideUrl, nowJST } from "../../lib/data";

export const GET: APIRoute = () => {
  // Metadata only (no body); summary_ja is included for matching.
  const guides = getGuides().map((doc) => ({
    ...doc.guide,
    slug: doc.slug,
    url: guideUrl(doc.guide),
  }));
  const body = {
    schema_version: 1,
    generated_at: nowJST(),
    count: guides.length,
    guides,
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
