import type { APIRoute } from "astro";
import { getAllDeals, slugOf, type Deal } from "../../../lib/data";
import { dealOgPng } from "../../../lib/og";

export function getStaticPaths() {
  return getAllDeals().map((deal) => ({
    params: { slug: slugOf(deal.id) },
    props: { deal },
  }));
}

export const GET: APIRoute = async ({ props }) => {
  const png = await dealOgPng(props.deal as Deal);
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" },
  });
};
