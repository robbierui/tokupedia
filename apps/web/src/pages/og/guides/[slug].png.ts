import type { APIRoute } from "astro";
import { getGuides, type Guide } from "../../../lib/data";
import { guideOgPng } from "../../../lib/og";

export function getStaticPaths() {
  return getGuides().map((doc) => ({
    params: { slug: doc.slug },
    props: { guide: doc.guide },
  }));
}

export const GET: APIRoute = async ({ props }) => {
  const png = await guideOgPng(props.guide as Guide);
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" },
  });
};
