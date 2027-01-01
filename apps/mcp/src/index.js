// トクペディア MCP server — Streamable HTTP, stateless, read-only, no auth.
// Data source: static JSON on tokupedia.pages.dev, edge-cached 10 min.
import { dealState } from "../../../packages/core/src/publication.ts";

const SITE = "https://tokupedia.pages.dev";
const CATEGORIES = ["points","money","telecom-infra","shopping-food","travel-leisure","government","car","housing","subscription","parenting-education","pet"];
const PROFILE_TAGS = [
  ...CATEGORIES.map((c) => `interest:${c}`),
  "household:has_child", "household:has_pet", "household:has_car", "household:homeowner", "household:renter",
  "can:mnp", "has:mynumber-card", "has:credit-card", "has:rakuten-account", "has:paypay-account",
];

const TOOLS = [
  {
    name: "search_deals",
    description: "Search active, unexpired money-saving deals in Japan. Returns verified_at and eligibility; always show conditions to the user. Never send personal information.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        query: { type: "string", maxLength: 100, description: "Keyword (Japanese OK), matched against title/summary/merchant/tags" },
        category: { type: "string", enum: CATEGORIES },
        grade: { type: "string", enum: ["S", "A", "B", "C"] },
        limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
      },
    },
  },
  {
    name: "match_profile",
    description: "Match deals to an owner's coarse profile tags only (enum whitelist). Do NOT send names, addresses, account numbers or any free-text personal data. Match score is not eligibility; unknown conditions must be checked against eligibility text and official sources.",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: {
        tags: { type: "array", maxItems: 10, items: { type: "string", enum: PROFILE_TAGS } },
        limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
      },
      required: ["tags"],
    },
  },
  {
    name: "get_guide",
    description: "Fetch a single evergreen guide by slug, returned as a full Markdown body. Discover valid slugs via search or https://tokupedia.pages.dev/api/guides.json",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: { slug: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,80}$" } },
      required: ["slug"],
    },
  },
  {
    name: "upcoming_deadlines",
    description: "List application deadlines and end dates for deals falling within the next N days (active deals only).",
    inputSchema: {
      type: "object", additionalProperties: false,
      properties: { days: { type: "integer", minimum: 1, maximum: 60, default: 30 } },
    },
  },
];

async function fetchJSON(ctx, path) {
  const url = SITE + path;
  const cache = typeof caches !== "undefined" ? caches.default : null;
  if (cache) {
    const hit = await cache.match(url);
    if (hit) return hit.json();
  }
  const res = await fetch(url, { headers: { "User-Agent": "tokupedia-mcp/1.0" } });
  if (!res.ok) throw new Error(`upstream ${path} HTTP ${res.status}`);
  const data = await res.json();
  if (cache && ctx?.waitUntil) {
    ctx.waitUntil(cache.put(url, new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" },
    })));
  }
  return data;
}

async function fetchPublicDeals(ctx, now) {
  const { deals, generated_at } = await fetchJSON(ctx, "/api/deals.json");
  const current = deals.map((deal) => ({ ...deal, ...dealState(deal, now) }));
  return { deals: current.filter((deal) => deal.is_public), generated_at };
}

function dealView(d) {
  return {
    id: d.id, slug: d.slug, title_ja: d.title_ja, summary_ja: d.summary_ja,
    category: d.category, grade: d.grade ?? null, merchant: d.merchant,
    value_min_jpy: d.value_min_jpy, value_max_jpy: d.value_max_jpy,
    required_spend_jpy: d.required_spend_jpy, certainty: d.certainty,
    end_at: d.end_at ?? null, deadlines: d.deadlines ?? [],
    eligibility: d.eligibility, eligibility_structured: d.eligibility_structured,
    verified_at: d.verified_at, verification_status: d.verification_status,
    effective_status: d.effective_status, source_urls: d.source_urls,
    is_expired: d.is_expired, days_left: d.days_left,
    url: SITE + d.url,
  };
}

const gradeScore = { S: 4, A: 3, B: 2, C: 1 };

async function callTool(ctx, name, args = {}) {
  const now = new Date();
  const asOf = now.toISOString();
  if (name === "search_deals") {
    const { query = "", category, grade, limit = 10 } = args;
    if (typeof query !== "string" || query.length > 100) throw new Error("query must be a string <=100 chars");
    if (category && !CATEGORIES.includes(category)) throw new Error("unknown category");
    if (grade && !gradeScore[grade]) throw new Error("unknown grade");
    const lim = Math.min(20, Math.max(1, Number(limit) || 10));
    const { deals, generated_at } = await fetchPublicDeals(ctx, now);
    const q = query.toLowerCase();
    const hits = deals
      .filter((d) => !category || d.category === category)
      .filter((d) => !grade || d.grade === grade)
      .filter((d) => !q || [d.title_ja, d.summary_ja, d.merchant, ...(d.tags || []), ...(d.search_keywords || [])]
        .join(" ").toLowerCase().includes(q))
      .sort((a, b) => (gradeScore[b.grade] || 0) - (gradeScore[a.grade] || 0) || (b.value_max_jpy || 0) - (a.value_max_jpy || 0))
      .slice(0, lim).map(dealView);
    return { as_of: asOf, data_generated_at: generated_at, count: hits.length, deals: hits };
  }
  if (name === "match_profile") {
    const tags = args.tags;
    if (!Array.isArray(tags) || tags.length > 10 || tags.some((t) => !PROFILE_TAGS.includes(t)))
      throw new Error("tags must be <=10 values from the whitelist enum; free text / personal data is rejected");
    const lim = Math.min(20, Math.max(1, Number(args.limit) || 10));
    const { deals, generated_at } = await fetchPublicDeals(ctx, now);
    const interests = new Set(tags.filter((t) => t.startsWith("interest:")).map((t) => t.slice(9)));
    const household = new Set(tags.filter((t) => t.startsWith("household:")).map((t) => t.slice(10)));
    const scored = deals.map((d) => {
      let score = gradeScore[d.grade] || 0;
      const reasons = [];
      if (interests.has(d.category)) { score += 3; reasons.push(`interest:${d.category}`); }
      const hh = d.eligibility_structured?.household || {};
      for (const [k, v] of Object.entries(hh)) {
        if (v === true && household.has(k)) { score += 4; reasons.push(`household:${k}`); }
        if (v === true && k === "homeowner" && household.has("renter")) score -= 10;
      }
      if (tags.includes("can:mnp") && (d.eligibility_structured?.requires || []).includes("carrier:mnp")) { score += 2; reasons.push("can:mnp"); }
      return { ...dealView(d), match_score: score, match_reasons: reasons };
    }).filter((d) => d.match_score > 0)
      .sort((a, b) => b.match_score - a.match_score || (b.value_max_jpy || 0) - (a.value_max_jpy || 0))
      .slice(0, lim);
    return {
      as_of: asOf, data_generated_at: generated_at, count: scored.length, deals: scored,
      note: "match_score is a ranking hint, not eligibility. Unknown (null/empty) conditions mean 'check eligibility text and official source', not 'ineligible'.",
    };
  }
  if (name === "get_guide") {
    const slug = args.slug;
    if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) throw new Error("invalid slug");
    const { guides, generated_at } = await fetchJSON(ctx, "/api/guides.json");
    const meta = guides.find((g) => g.slug === slug);
    if (!meta) throw new Error(`guide not found: ${slug}. Available: ${guides.map((g) => g.slug).join(", ")}`);
    let body = null;
    try { body = (await fetchJSON(ctx, `/api/guides/${slug}.json`)).body_markdown ?? null; } catch { /* body endpoint may not be deployed yet */ }
    return {
      as_of: asOf, data_generated_at: generated_at,
      guide: { ...meta, url: SITE + meta.url, body_markdown: body },
      ...(body ? {} : { note: "Body endpoint unavailable; read the human page at guide.url" }),
    };
  }
  if (name === "upcoming_deadlines") {
    const days = Math.min(60, Math.max(1, Number(args.days) || 30));
    const until = new Date(now.getTime() + days * 86400000);
    const { deals, generated_at } = await fetchPublicDeals(ctx, now);
    const events = [];
    for (const d of deals) {
      const points = [...(d.deadlines || []).map((x) => ({ kind: x.kind, at: x.at, label_ja: x.label_ja ?? null })),
        ...(d.end_at ? [{ kind: "end", at: d.end_at, label_ja: "終了" }] : [])];
      for (const p of points) {
        const at = new Date(p.at);
        if (at > now && at <= until) events.push({ ...p, deal_id: d.id, slug: d.slug, title_ja: d.title_ja, grade: d.grade ?? null, verified_at: d.verified_at, url: SITE + d.url });
      }
    }
    events.sort((a, b) => new Date(a.at) - new Date(b.at));
    return { as_of: asOf, data_generated_at: generated_at, days, count: events.length, deadlines: events.slice(0, 50) };
  }
  throw new Error(`unknown tool: ${name}`);
}

const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

async function handleRpc(ctx, msg) {
  const { id = null, method, params = {} } = msg || {};
  try {
    switch (method) {
      case "initialize":
        return rpcResult(id, {
          protocolVersion: params.protocolVersion || "2025-03-26",
          capabilities: { tools: {} },
          serverInfo: { name: "tokupedia", version: "1.0.0" },
          instructions: "Read-only deals/guides for people living in Japan. Send only coarse profile tags, never personal data. Always show eligibility and verified_at; re-check official source_urls before recommending action.",
        });
      case "notifications/initialized":
      case "notifications/cancelled":
        return null;
      case "ping":
        return rpcResult(id, {});
      case "tools/list":
        return rpcResult(id, { tools: TOOLS });
      case "tools/call": {
        const out = await callTool(ctx, params.name, params.arguments || {});
        return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out });
      }
      default:
        return rpcError(id, -32601, `method not found: ${method}`);
    }
  } catch (e) {
    if (method === "tools/call")
      return rpcResult(id, { content: [{ type: "text", text: String(e.message || e) }], isError: true });
    return rpcError(id, -32603, String(e.message || e));
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") {
      return Response.json({
        name: "tokupedia-mcp", version: "1.0.0",
        description: "Read-only MCP server for トクペディア (deals & life guides for residents of Japan). POST JSON-RPC to /mcp.",
        endpoint: "/mcp", tools: TOOLS.map((t) => t.name),
        site: SITE, llms_txt: `${SITE}/llms.txt`,
        privacy: "No auth, no storage, no profile logging. Send coarse enum tags only, never personal data.",
      });
    }
    if (url.pathname !== "/mcp") return new Response("not found", { status: 404 });
    if (request.method !== "POST")
      return Response.json(rpcError(null, -32600, "POST only (Streamable HTTP, stateless)"), { status: 405 });
    const text = await request.text();
    if (text.length > 8192) return Response.json(rpcError(null, -32600, "body too large (max 8KB)"), { status: 413 });
    let msg;
    try { msg = JSON.parse(text); } catch { return Response.json(rpcError(null, -32700, "parse error"), { status: 400 }); }
    const out = await handleRpc(ctx, msg);
    if (!out) return new Response(null, { status: 202 });
    return Response.json(out);
  },
};

export { TOOLS, PROFILE_TAGS, handleRpc };
