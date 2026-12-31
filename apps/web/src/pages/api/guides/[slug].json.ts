import type { APIRoute, GetStaticPaths } from "astro";
import { getGuides, guideUrl, nowJST } from "../../../lib/data";

export const getStaticPaths: GetStaticPaths = () =>
  getGuides().map((doc) => ({ params: { slug: doc.slug }, props: { doc } }));

export const GET: APIRoute = ({ props }) => {
  const { doc } = props as { doc: ReturnType<typeof getGuides>[number] };
  const body = {
    schema_version: 1,
    generated_at: nowJST(),
    guide: { ...doc.guide, slug: doc.slug, url: guideUrl(doc.guide) },
    body_markdown: doc.body,
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
