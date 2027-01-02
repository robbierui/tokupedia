import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { execFileSync } from "node:child_process";
import worker from "../apps/mcp/src/index.js";
import { dealState } from "../packages/core/src/publication.ts";

test("end_at is inclusive, with partial days rounded up", () => {
  const deal = { status: "active", verification_status: "verified", end_at: "2027-01-01T00:00:00+09:00" };
  const end = Date.parse(deal.end_at);
  assert.equal(dealState(deal, new Date(end - 1)).days_left, 1);
  assert.equal(dealState(deal, new Date(end)).is_public, true);
  const past = dealState(deal, new Date(end + 1));
  assert.equal(past.is_expired, true);
  assert.equal(past.is_public, false);
  assert.equal(past.effective_status, "expired");
  assert.equal(dealState({ status: "active" }).days_left, null);
});

const deals = [
  { id: "deal-live" },
  { id: "deal-expired", end_at: "2000-01-01T00:00:00+09:00" },
  { id: "deal-archived", status: "archived" },
  { id: "deal-review", status: "needs_review" },
].map((fields) => ({
  title_ja: fields.id, summary_ja: fields.id, category: "points", grade: "A", status: "active",
  verification_status: "verified", verified_at: "2026-12-01",
  deadlines: [{ kind: "grant", at: new Date(Date.now() + 86400000).toISOString() }],
  ...fields,
}));

test("static API, listing, Pagefind markup, ICS and sitemap share the public set", (t) => {
  const root = mkdtempSync(join(tmpdir(), "publication-"));
  const outDir = join(root, "dist");
  const read = (file) => readFileSync(join(outDir, file), "utf8");
  // Isolate Astro's module cache and data root for each build.
  const build = () => execFileSync("astro", ["build", "--outDir", outDir], {
    cwd: "apps/web",
    env: { ...process.env, TOKUPEDIA_ROOT: root },
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "data/deals"), { recursive: true });
  mkdirSync(join(root, "content/guides"), { recursive: true });
  for (const deal of deals) {
    writeFileSync(join(root, "data/deals", deal.id + ".yaml"), JSON.stringify(deal));
  }
  build();
  const api = JSON.parse(read("api/deals.json"));
  assert.equal(api.count, 1);
  assert.deepEqual(api.deals.map((d) => d.id), ["deal-live"]);
  assert.equal(api.deals[0].is_expired, false);
  assert.equal(api.deals[0].days_left, null);
  for (const file of ["deals/index.html", "api/calendar.ics", "api/calendar/points.ics"]) {
    const body = read(file);
    assert.match(body, /deal-live/);
    assert.doesNotMatch(body, /deal-(expired|archived|review)/);
  }
  assert.match(read("api/calendar.ics"), /METHOD:PUBLISH/);
  assert.match(read("deals/live/index.html"), /data-pagefind-body/);
  assert.doesNotMatch(read("deals/expired/index.html"), /data-pagefind-body/);
  const sitemap = read("sitemap.xml");
  assert.match(sitemap, /\/deals\/live\//);
  assert.doesNotMatch(sitemap, /\/deals\/(expired|archived|review)\//);

  // Only an undated deal remains. Empty downloads still need a component.
  writeFileSync(join(root, "data/deals/deal-live.yaml"), JSON.stringify({ ...deals[0], deadlines: [] }));
  build();
  const empty = read("api/calendar.ics");
  assert.match(empty, /BEGIN:VTIMEZONE/);
  assert.doesNotMatch(empty, /BEGIN:VEVENT|METHOD:PUBLISH/);
});

test("all MCP deal tools recheck cached active records, even with a future grant", async (t) => {
  const cached = deals.map((deal) => ({
    ...deal, effective_status: "active", is_expired: false, days_left: 10,
  }));
  t.mock.method(globalThis, "fetch", async () => Response.json({ deals: cached }));
  for (const name of ["search_deals", "match_profile", "upcoming_deadlines"]) {
    const request = new Request("https://mcp.test/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { tags: [] } },
      }),
    });
    const { result } = await (await worker.fetch(request, {}, {})).json();
    const data = result.structuredContent;
    assert.equal(data.count, 1, name);
    if (name === "upcoming_deadlines") {
      assert.equal(data.deadlines[0].deal_id, "deal-live");
    } else {
      assert.equal(data.deals[0].id, "deal-live");
      assert.equal(data.deals[0].days_left, null);
    }
  }
});

test("pending deals stay in 速報 only: ungraded, out of RSS/X/sitemap, hidden after the due date", (t) => {
  const root = mkdtempSync(join(tmpdir(), "flash-"));
  const outDir = join(root, "dist");
  const read = (file) => readFileSync(join(outDir, file), "utf8");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "data/deals"), { recursive: true });
  mkdirSync(join(root, "content/guides"), { recursive: true });
  const dueSoon = new Date(Date.now() + 2 * 86400000).toISOString();
  const duePast = new Date(Date.now() - 86400000).toISOString();
  const deal = (fields) => ({
    title_ja: fields.id, summary_ja: fields.id, category: "points", grade: "A", status: "active",
    verification_status: "verified", verified_at: "2026-12-01",
    deadlines: [{ kind: "grant", at: new Date(Date.now() + 86400000).toISOString() }],
    ...fields,
  });
  const pending = (fields) => deal({
    grade: "B", verification_status: "pending", verification_due_at: dueSoon,
    // A high value would top the ranking if a pending deal ever leaked into it.
    value_max_jpy: 999_999,
    ...fields,
  });
  const fixtures = [
    deal({ id: "deal-live" }),
    pending({ id: "deal-flash" }),
    pending({ id: "deal-flash-overdue", verification_due_at: duePast }),
    pending({ id: "deal-flash-money", category: "money" }),
    pending({ id: "deal-flash-card", tags: ["クレジットカード"] }),
  ];
  for (const deal of fixtures) {
    writeFileSync(join(root, "data/deals", deal.id + ".yaml"), JSON.stringify(deal));
  }
  // One guide, so the listing shelf (category → deals) has something to shelve.
  writeFileSync(join(root, "content/guides", "guide-points.md"), `---
${JSON.stringify({
    schema_version: 1, id: "guide-points", type: "guide", title_ja: "guide-points",
    summary_ja: "guide-points", category: "points", tags: [], source_urls: [],
    verification_status: "verified", verified_at: "2026-12-01",
    created_at: "2026-12-01T00:00:00+09:00", updated_at: "2026-12-01T00:00:00+09:00",
    status: "published",
  })}
---

# guide-points
`);
  execFileSync("astro", ["build", "--outDir", outDir], {
    cwd: "apps/web",
    env: { ...process.env, TOKUPEDIA_ROOT: root },
  });

  // The public set (API, RSS, sitemap, calendar) never carries pending records.
  const api = JSON.parse(read("api/deals.json"));
  assert.deepEqual(api.deals.map((d) => d.id), ["deal-live"]);
  assert.match(read("rss.xml"), /deal-live/);
  assert.match(read("api/calendar.ics"), /deal-live/);
  assert.match(read("sitemap.xml"), /\/deals\/live\//);
  for (const file of ["rss.xml", "api/calendar.ics", "sitemap.xml"]) {
    const body = read(file);
    for (const slug of ["flash", "flash-overdue", "flash-money", "flash-card"]) {
      assert.doesNotMatch(body, new RegExp(`deal-${slug}`), file);
      assert.doesNotMatch(body, new RegExp(`deals/${slug}/`), file);
    }
  }

  // The listing shows a 速報 section with 要確認, but no grade and no excluded deals.
  const listing = read("deals/index.html");
  const flashStart = listing.indexOf('id="flash"');
  const flashEnd = listing.indexOf("</section>", flashStart);
  assert.ok(flashStart > 0 && flashEnd > flashStart, "flash section is rendered");
  const flashHtml = listing.slice(flashStart, flashEnd);
  assert.match(flashHtml, /速報（要確認）/);
  assert.match(flashHtml, /deal-flash/);
  assert.doesNotMatch(flashHtml, /data-grade/);
  assert.doesNotMatch(flashHtml, /grade-tag/);
  for (const id of ["deal-flash-overdue", "deal-flash-money", "deal-flash-card"]) {
    assert.doesNotMatch(listing, new RegExp(id));
  }

  // Home: neither featured nor ranking picks up pending records.
  const home = read("index.html");
  const featuredHtml = home.slice(home.indexOf("注目の厳選"), home.indexOf("新着お得情報"));
  assert.doesNotMatch(featuredHtml, /deal-flash/);
  const rankStart = home.indexOf('<ol class="rank-list">');
  const rankHtml = home.slice(rankStart, home.indexOf("</ol>", rankStart));
  assert.match(rankHtml, /deal-live/);
  assert.doesNotMatch(rankHtml, /deal-flash/);
  assert.match(home, /速報（要確認）/);

  // Detail page: 要確認 badge, no rank, no X share payload, out of the search index.
  const detail = read("deals/flash/index.html");
  assert.match(detail, /要確認/);
  assert.doesNotMatch(detail, /ランク/);
  assert.doesNotMatch(detail, /data-share-x/);
  assert.doesNotMatch(detail, /data-pagefind-body/);
  assert.match(read("deals/live/index.html"), /data-share-x/);

  // Related shelves (detail + listing) never recommend pending or expired records.
  const shelves = (file) =>
    [...read(file).matchAll(/<ul class="tight related-list">([\s\S]*?)<\/ul>/g)].map((m) => m[1]);
  for (const file of ["deals/flash/index.html", "deals/flash-overdue/index.html", "guides/index.html"]) {
    const found = shelves(file);
    assert.ok(found.length >= 1, `${file}: related shelf is rendered`);
    assert.match(found.join("\n"), /deals\/live\//, file);
    for (const shelf of found) {
      for (const slug of ["flash", "flash-overdue", "flash-money", "flash-card", "expired"]) {
        assert.doesNotMatch(shelf, new RegExp(`deals/${slug}/`), file);
      }
    }
  }
});
