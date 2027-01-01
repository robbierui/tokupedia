import type { APIRoute } from "astro";
import { SITE_URL } from "../lib/data";

export const GET: APIRoute = () => {
  const content = `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;

  return new Response(content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
};
