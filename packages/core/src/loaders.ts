/**
 * Single data-access entry point for tokupedia content.
 * Web/app/API code must load deals and guides through here,
 * never by constructing paths into data/ or content/ themselves.
 * Node-only (build time); not for browser bundles.
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { parse as parseYaml } from "yaml";
import type { Deal, Guide, SeasonalCalendar } from "./types";
import { SCHEMA_VERSION, dealStatus } from "./types";
import vocabulary from "./deal-tags.json";

export interface GuideDoc {
  guide: Guide;
  /** Markdown body without frontmatter */
  body: string;
  slug: string;
}

export function findRepoRoot(start: string = process.cwd()): string {
  if (process.env.TOKUPEDIA_ROOT) return process.env.TOKUPEDIA_ROOT;
  let dir = start;
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, "data", "deals")) && existsSync(join(dir, "content", "guides"))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`tokupedia repo root not found from ${start}; set TOKUPEDIA_ROOT`);
}

const canonicalTags = new Set<string>(vocabulary.canonical);
const aliases = new Map<string, string>(Object.entries(vocabulary.aliases));
const legacyById = new Map<string, Record<string, string | null>>(Object.entries(vocabulary.legacyById));

function normalizeDealTags(deal: Deal): string[] {
  const legacy = new Map(Object.entries(legacyById.get(deal.id) ?? {}));
  const tags = new Set<string>();
  for (const raw of deal.tags ?? []) {
    const tag = legacy.has(raw) ? legacy.get(raw) : aliases.get(raw) ?? raw;
    if (tag === null) continue; // Already present in merchant.
    if (!tag || !canonicalTags.has(tag)) {
      throw new Error(`${deal.id}: unknown deal tag ${raw}`);
    }
    tags.add(tag);
  }
  return [...tags];
}

export function loadDeals(root: string = findRepoRoot()): Deal[] {
  const dir = join(root, "data", "deals");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
    .sort()
    .map((f) => {
      const deal = parseYaml(readFileSync(join(dir, f), "utf-8")) as Deal;
      const tags = normalizeDealTags(deal);
      const keywords = (deal.tags ?? []).filter((raw) => !tags.includes(raw) && !deal.merchant.includes(raw));
      return { ...deal, tags, search_keywords: keywords };
    });
}

export function loadGuides(root: string = findRepoRoot()): GuideDoc[] {
  const dir = join(root, "content", "guides");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => {
      const raw = readFileSync(join(dir, f), "utf-8");
      const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
      if (!m) throw new Error(`${f}: frontmatter not closed`);
      return {
        guide: parseYaml(m[1]) as Guide,
        body: m[2],
        slug: f.replace(/\.md$/, ""),
      };
    });
}

const SEASONAL_FILE = "events_calendar.yml";

/**
 * Seasonal windows from data/events_calendar.yml. Build roots (tests, isolated
 * checkouts) may not ship the file: treat it as "no seasonal events" there.
 */
export function loadSeasonalCalendar(root: string = findRepoRoot()): SeasonalCalendar {
  const path = join(root, "data", SEASONAL_FILE);
  if (!existsSync(path)) return { schema_version: SCHEMA_VERSION, events: [] };
  const data = parseYaml(readFileSync(path, "utf-8")) as SeasonalCalendar | null;
  if (!data || !Array.isArray(data.events)) {
    throw new Error(`${SEASONAL_FILE}: events must be a list`);
  }
  return { schema_version: data.schema_version ?? SCHEMA_VERSION, events: data.events };
}

const GRADE_ORDER: Record<string, number> = { S: 0, A: 1, B: 2, C: 3 };

/** Active first (grade, then soonest end), expired/archived sink to the bottom. */
export function sortDeals(deals: Deal[], now: Date = new Date()): Deal[] {
  const rank = (d: Deal) => {
    const s = dealStatus(d, now);
    return s === "active" ? 0 : s === "needs_review" ? 1 : s === "expired" ? 2 : 3;
  };
  return [...deals].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    const g = (GRADE_ORDER[a.grade ?? "C"] ?? 3) - (GRADE_ORDER[b.grade ?? "C"] ?? 3);
    if (g !== 0) return g;
    const ea = a.end_at ? new Date(a.end_at).getTime() : Infinity;
    const eb = b.end_at ? new Date(b.end_at).getTime() : Infinity;
    return ea - eb;
  });
}

export function slugOf(id: string): string {
  return id.replace(/^(deal|guide)-/, "");
}
