import type { APIRoute } from "astro";
import {
  dealUrl,
  dealsAsOf,
  getDeals,
  nowJST,
  slugOf,
} from "../../lib/data";

export const GET: APIRoute = () => {
  const deals = getDeals().map(({ is_public, ...deal }) => ({
    ...deal,
    slug: slugOf(deal.id),
    url: dealUrl(deal),
  }));
  const body = {
    schema_version: 1,
    generated_at: nowJST(dealsAsOf),
    count: deals.length,
    deals,
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
