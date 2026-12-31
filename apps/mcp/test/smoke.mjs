// Local smoke test: runs the Worker fetch handler in Node against the live static API.
import worker from "../src/index.js";

const post = (body) =>
  worker.fetch(new Request("https://mcp.test/mcp", { method: "POST", body: JSON.stringify(body) }), {}, {});

const show = async (label, res) => {
  const j = await res.json();
  const text = j.result?.content?.[0]?.text;
  console.log(`\n== ${label} (HTTP ${res.status}) ==`);
  console.log(text ? text.slice(0, 600) : JSON.stringify(j).slice(0, 600));
  return j;
};

await show("GET /", await worker.fetch(new Request("https://mcp.test/"), {}, {}));
await show("initialize", await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }));
const list = await show("tools/list", await post({ jsonrpc: "2.0", id: 2, method: "tools/list" }));
console.log("tools:", list.result.tools.map((t) => t.name).join(", "));
await show("search_deals grade=S", await post({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "search_deals", arguments: { grade: "S", limit: 3 } } }));
await show("match_profile", await post({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "match_profile", arguments: { tags: ["household:has_pet", "interest:points"], limit: 3 } } }));
await show("match_profile PII rejected", await post({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "match_profile", arguments: { tags: ["name:Tanaka"] } } }));
await show("get_guide telecom-review", await post({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "get_guide", arguments: { slug: "telecom-review" } } }));
await show("upcoming_deadlines 60d", await post({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "upcoming_deadlines", arguments: { days: 60 } } }));
await show("ping", await post({ jsonrpc: "2.0", id: 8, method: "ping" }));
