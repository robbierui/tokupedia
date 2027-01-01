import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { execFileSync } from "node:child_process";
import worker from "../apps/mcp/src/index.js";
import { dealState } from "../packages/core/src/publication.ts";

test("end_at is inclusive, with partial days rounded up", () => {
  const deal = { status: "active", end_at: "2027-01-01T00:00:00+09:00" };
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
