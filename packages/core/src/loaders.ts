/**
 * Single data-access entry point for tokupedia content.
 * Web/app/API code must load deals and guides through here,
 * never by constructing paths into data/ or content/ themselves.
 * Node-only (build time); not for browser bundles.
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { parse as parseYaml } from "yaml";
import type { Deal, Guide } from "./types";
import { dealStatus } from "./types";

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

export function loadDeals(root: string = findRepoRoot()): Deal[] {
  const dir = join(root, "data", "deals");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
    .sort()
    .map((f) => parseYaml(readFileSync(join(dir, f), "utf-8")) as Deal);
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
