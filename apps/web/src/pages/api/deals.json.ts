import type { APIRoute } from "astro";
import {
  dealUrl,
  dealsAsOf,
  getDeals,
  nowJST,
  slugOf,
} from "../../lib/data";

export const GET: APIRoute = () => {
  // Internal publication flags stay out of the public API.
  const deals = getDeals().map(({ is_public, is_flash, verification_overdue, ...deal }) => ({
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
