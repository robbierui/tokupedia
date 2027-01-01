import type { APIRoute } from "astro";
import { SITE_URL, getDeals, getGuides, nowJST } from "../lib/data";

export const GET: APIRoute = () => {
  const body = `# トクペディア (Tokupedia)

> Open-source collection of money-saving deals and evergreen life guides for
> people living in Japan (residents who read Japanese; assumes a Japanese bank
> account, credit card, smartphone, My Number card, etc.). No ads, no affiliate
> links. Every entry cites official sources and a verification date.
> 日本在住者向けのお得情報とくらしの攻略ガイド。広告・アフィリエイトなし。
> 各情報に公式ソースと確認日（verified_at）を付けています。

Generated: ${nowJST()} / Deals: ${getDeals().length} / Guides: ${getGuides().length}

## Machine-readable endpoints（AIアシスタント向けAPI）

- ${SITE_URL}/api/deals.json — active deals, full fields + effective_status + is_expired + days_left + url
- ${SITE_URL}/api/guides.json — guide metadata (summary included, body excluded) + url
- ${SITE_URL}/api/calendar.ics — deadlines and end dates as iCalendar events
- ${SITE_URL}/rss.xml — deals + guides, newest update first (RSS 2.0)
- ${SITE_URL}/llms.txt — this file
- Human pages: ${SITE_URL}/deals/ , ${SITE_URL}/guides/ , ${SITE_URL}/calendar/

These are static files regenerated on each deploy; poll politely (a few times
a day is plenty) and cache.

## MCP server（AIアシスタント向け）

- Endpoint (Streamable HTTP, stateless, read-only, no auth):
  https://tokupedia-mcp.ruihao.workers.dev/mcp
- Tools: search_deals / match_profile / get_guide / upcoming_deadlines
- match_profile accepts coarse enum tags only (interest:<category>,
  household:has_child|has_pet|has_car|homeowner|renter, can:mnp,
  has:mynumber-card|credit-card|rakuten-account|paypay-account).
  NEVER send names, addresses, account numbers or free-text personal data.
- Guide bodies: ${SITE_URL}/api/guides/{slug}.json
- Assistant skill pack: skills/tokupedia/SKILL.md in the GitHub repo.

## Field guide / フィールド説明

Deal fields (schema_version: 1):
- grade: S/A/B/C editorial rank (optional; ungraded = not yet assessed).
- value_min_jpy / value_max_jpy: JPY value range; null = not calculable
  (never invent a number). required_spend_jpy: spend needed to qualify, or null.
- certainty: "certain" = guaranteed if conditions are met; "estimated" =
  depends on usage/assumptions; "lottery" = draw-based, may get nothing.
- deadlines: [{kind: entry|purchase|use|grant|other, at: ISO 8601 +09:00,
  label_ja?}]. end_at is the overall end of the offer.
- status is stored as active|archived|needs_review only. "expired" is never
  stored. Only active deals at generated_at are listed. is_expired is true
  once end_at has passed. days_left rounds remaining 24-hour periods up
  (null without end_at). Recheck end_at when using a cached response.
- eligibility: human-readable conditions (Japanese). Always show these to the
  user when recommending; do not rely on the structured form alone.
- eligibility_structured: machine-judgeable conditions for matching an
  owner's profile:
  - region_codes: ISO 3166-2:JP codes (["JP"] = nationwide, ["JP-13"] =
    Tokyo). Empty array = unknown, not "everywhere".
  - new_customer_only: true = new customers only (exclude owners who already
    have the product), false = existing customers OK, null = unknown.
  - requires: prerequisites such as "card:rakuten-card", "carrier:mnp"
    (mobile number portability), "account:rakuten-bank", "mynumber-card".
    If the owner lacks a requirement, say what must be obtained first.
  - household: {has_child, has_pet, has_car, homeowner} booleans when the
    offer targets that household type; null/absent = no household condition.
  Matching rule of thumb: exclude only on a definite mismatch (region,
  new_customer_only=true while already a customer, household flag the owner
  clearly does not meet). Unknown (null/empty) means "check eligibility text
  and official source", not "ineligible".
- verified_at: date a human/AI last checked the entry against the official
  source (JST). verification_status: pending|verified|rejected. Treat old or
  pending entries with extra caution and re-check source_urls.
  Pending (unverified) records are NOT published here, in /rss.xml, in the
  sitemap or in the MCP tools: they appear only in the site's 速報 section and
  drop out automatically after verification_due_at (their verification
  deadline). Financial and credit-card offers never appear as 速報.
- source_urls: official source pages. risk_notes: caveats (point expiry,
  auto-renewal, caps...). related_ids: ids of related deals/guides.
- category: one of points, money, telecom-infra, shopping-food,
  travel-leisure, government, car, housing, subscription,
  parenting-education, pet.

Guide fields: metadata mirrors deals; status published|draft|archived|
needs_review (the API lists published guides). Read the full text at url.

## Usage etiquette / 使用礼儀

- Always tell the user the verification date (確認日: verified_at) and link
  the official source (source_urls) before they act; conditions change.
  公式ソースを優先し、確認日を明示してください。
- Do not present estimated/lottery values as guaranteed money.
- Expired deal detail URLs remain available for reference; do not recommend them as current.
- Data license: CC BY 4.0 — attribute as 「出典: トクペディア」 with a link.
  Code: MIT.
- No personal data is collected by this site; favorites live in the browser.
`;
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
