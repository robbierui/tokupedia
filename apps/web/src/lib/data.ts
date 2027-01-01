/**
 * Web-side data access. All content comes through @tokupedia/core loaders;
 * this module only normalizes optional/missing fields (data migration may
 * lag behind the schema) and provides display helpers.
 */
import {
  CATEGORIES,
  SEASONAL_PHASE_LABEL,
  dealState,
  loadDeals,
  loadGuides,
  loadSeasonalCalendar,
  seasonalStates,
  slugOf,
  sortDeals,
  type CategoryId,
  type Deal,
  type DealStatus,
  type Guide,
  type SeasonalEvent,
  type SeasonalState,
} from "@tokupedia/core";

export const SITE_URL = "https://tokupedia.pages.dev";
export { CATEGORIES, SEASONAL_PHASE_LABEL, slugOf };
export type { CategoryId, Deal, DealStatus, Guide, SeasonalEvent, SeasonalState };

type Raw = Record<string, any>;

/** Fill schema defaults so pre-migration YAML renders the same as migrated data. */
function normalizeDeal(raw: Raw): Deal {
  const legacyValue =
    typeof raw.value_jpy_estimate === "number" ? raw.value_jpy_estimate : null;
  const status = ["active", "archived", "needs_review"].includes(raw.status)
    ? raw.status
    : "active"; // legacy "expired" (if any) is derived from end_at instead
  return {
    ...raw,
    schema_version: raw.schema_version ?? 1,
    tags: raw.tags ?? [],
    source_urls: raw.source_urls ?? [],
    risk_notes: raw.risk_notes ?? [],
    related_ids: raw.related_ids ?? [],
    verification_status:
      raw.verification_status ?? (raw.verified_at ? "verified" : "pending"),
    created_at: raw.created_at ?? raw.updated_at ?? raw.verified_at ?? "",
    updated_at: raw.updated_at ?? raw.verified_at ?? raw.created_at ?? "",
    value_min_jpy: raw.value_min_jpy ?? legacyValue,
    value_max_jpy: raw.value_max_jpy ?? legacyValue,
    required_spend_jpy: raw.required_spend_jpy ?? null,
    certainty: raw.certainty ?? "estimated",
    deadlines: raw.deadlines ?? [],
    eligibility: raw.eligibility ?? [],
    eligibility_structured: raw.eligibility_structured ?? {
      region_codes: [],
      new_customer_only: null,
      requires: [],
      household: null,
    },
    steps: raw.steps ?? [],
    status,
  } as Deal;
}

function normalizeGuide(raw: Raw): Guide {
  return {
    ...raw,
    schema_version: raw.schema_version ?? 1,
    tags: raw.tags ?? [],
    source_urls: raw.source_urls ?? [],
    risk_notes: raw.risk_notes ?? [],
    related_ids: raw.related_ids ?? [],
    verification_status:
      raw.verification_status ?? (raw.verified_at ? "verified" : "pending"),
    created_at: raw.created_at ?? raw.updated_at ?? raw.verified_at ?? "",
    updated_at: raw.updated_at ?? raw.verified_at ?? raw.created_at ?? "",
    status: raw.status ?? "published",
  } as Guide;
}

export type EvaluatedDeal = Deal & ReturnType<typeof dealState>;
export const dealsAsOf = new Date();
let allDealsCache: EvaluatedDeal[] | undefined;
let dealsCache: EvaluatedDeal[] | undefined;
let flashCache: EvaluatedDeal[] | undefined;
let guidesCache: { guide: Guide; body: string; slug: string }[] | undefined;

/** Include historical records only for permanent detail URLs and saved favorites. */
export function getAllDeals(): EvaluatedDeal[] {
  allDealsCache ??= sortDeals(loadDeals().map((d) => normalizeDeal(d as Raw)), dealsAsOf)
    .map((deal) => ({ ...deal, ...dealState(deal, dealsAsOf) }));
  return allDealsCache;
}

/** The public set: verified, running deals. Feeds, API, RSS, sitemap, calendar. */
export function getDeals(): EvaluatedDeal[] {
  dealsCache ??= getAllDeals().filter((deal) => deal.is_public);
  return dealsCache;
}

let seasonalCache: SeasonalState[] | undefined;

/** Seasonal windows (data/events_calendar.yml): running first, then next up. */
export function getSeasonalEvents(): SeasonalState[] {
  seasonalCache ??= seasonalStates(loadSeasonalCalendar().events, dealsAsOf);
  return seasonalCache;
}

/** Running or about to start (lead/予告 included); ended windows are dropped. */
export function getOpenSeasonalEvents(limit = 0): SeasonalState[] {
  const open = getSeasonalEvents().filter((s) => s.phase !== "ended");
  return limit > 0 ? open.slice(0, limit) : open;
}

/**
 * 速報: pending records shown in their own section. Never part of getDeals(),
 * so featured/ranking, RSS, JSON API, sitemap, calendar and search skip them.
 * Soonest verification deadline first.
 */
export function getFlashDeals(): EvaluatedDeal[] {
  flashCache ??= getAllDeals()
    .filter((deal) => deal.is_flash)
    .sort((a, b) => {
      const da = a.verification_due_at ? Date.parse(a.verification_due_at) : Infinity;
      const db = b.verification_due_at ? Date.parse(b.verification_due_at) : Infinity;
      return da - db;
    });
  return flashCache;
}

export function getGuides() {
  guidesCache ??= loadGuides()
    .map((doc) => ({
      guide: normalizeGuide(doc.guide as Raw),
      body: doc.body,
      slug: slugOf(doc.guide.id) || doc.slug,
    }))
    .filter((doc) => doc.guide.status === "published");
  return guidesCache;
}

export const dealUrl = (deal: Deal) => `/deals/${slugOf(deal.id)}/`;
export const guideUrl = (guide: Guide) => `/guides/${slugOf(guide.id)}/`;

export function categoryLabel(id: string): string {
  return CATEGORIES.find((c) => c.id === id)?.label_ja ?? id;
}

/** Categories that actually have deals (empty shelves are not displayed). */
export function categoriesWithDeals() {
  const deals = getDeals();
  return CATEGORIES.map((c) => ({
    ...c,
    dealCount: deals.filter((d) => d.category === c.id).length,
    guideCount: getGuides().filter((g) => g.guide.category === c.id).length,
  })).filter((c) => c.dealCount > 0);
}

export interface RelatedItem {
  id: string;
  type: "deal" | "guide";
  title_ja: string;
  url: string;
}

export function resolveRelated(ids: string[] | undefined): RelatedItem[] {
  if (!ids?.length) return [];
  const deals = getDeals();
  const guides = getGuides();
  const out: RelatedItem[] = [];
  for (const id of ids) {
    const deal = deals.find((d) => d.id === id);
    if (deal) {
      out.push({ id, type: "deal", title_ja: deal.title_ja, url: dealUrl(deal) });
      continue;
    }
    const doc = guides.find((g) => g.guide.id === id);
    if (doc) {
      out.push({ id, type: "guide", title_ja: doc.guide.title_ja, url: guideUrl(doc.guide) });
    }
  }
  return out;
}

// ---------- dynamic related (user decision 2026-12-31: no manual upkeep) ----------

/** Ecosystem keywords matched against merchant/tags/title until a structured field lands. */
const ECOSYSTEM_KEYWORDS = [
  "楽天", "PayPay", "dポイント", "d払い", "Vポイント", "Ponta", "WAON",
  "nanaco", "JAL", "ANA", "au PAY", "Suica", "マイナポイント",
  // concept words so cross-category guides can relate (保険/解約/乗り換え…)
  "保険", "解約", "乗り換え", "チャージ", "年会費", "決済",
];

function ecosystemsOf(text: string): Set<string> {
  return new Set(ECOSYSTEM_KEYWORDS.filter((k) => text.includes(k)));
}

export interface RelatedSource {
  id: string;
  category: string;
  tags: string[];
  title_ja: string;
  merchant?: string;
  related_ids?: string[];
}

export type RelatedType = RelatedItem["type"];

interface RelatedCandidate {
  item: RelatedItem;
  category: string;
  tags: string[];
  /** free text scanned for ecosystem keywords (merchant + title + tags) */
  text: string;
}

/** Every recommendable item: the public deal set plus published guides. */
function relatedCandidates(types?: readonly RelatedType[]): RelatedCandidate[] {
  const allowed = (type: RelatedType) => !types || types.includes(type);
  const out: RelatedCandidate[] = [];
  if (allowed("deal")) {
    for (const d of getDeals()) {
      out.push({
        item: { id: d.id, type: "deal", title_ja: d.title_ja, url: dealUrl(d) },
        category: d.category,
        tags: d.tags,
        text: `${d.merchant} ${d.title_ja} ${d.tags.join(" ")}`,
      });
    }
  }
  if (allowed("guide")) {
    for (const doc of getGuides()) {
      const g = doc.guide;
      out.push({
        item: { id: g.id, type: "guide", title_ja: g.title_ja, url: guideUrl(g) },
        category: g.category,
        tags: g.tags,
        text: `${g.title_ja} ${g.tags.join(" ")}`,
      });
    }
  }
  return out;
}

export interface RelatedOptions {
  /** Keep only these kinds; manual related_ids are filtered the same way. */
  types?: readonly RelatedType[];
  /** Drop dynamic matches weaker than this score (manual ones are kept). */
  minScore?: number;
}

/**
 * Related items without manual maintenance: manual related_ids first
 * (CI only checks they exist; symmetry is not required), then dynamic
 * matches scored by shared ecosystem (2) + same category (2) + shared
 * tags (1 each). Expired/archived deals are never recommended.
 */
export function dynamicRelated(
  src: RelatedSource,
  limit = 4,
  { types, minScore = 1 }: RelatedOptions = {},
): RelatedItem[] {
  const allowed = (type: RelatedType) => !types || types.includes(type);
  const manual = resolveRelated(src.related_ids).filter((item) => allowed(item.type));
  const seen = new Set([src.id, ...manual.map((r) => r.id)]);
  const srcEco = ecosystemsOf(`${src.merchant ?? ""} ${src.title_ja} ${src.tags.join(" ")}`);
  const scored: { item: RelatedItem; score: number }[] = [];
  for (const c of relatedCandidates(types)) {
    if (seen.has(c.item.id)) continue;
    let score = 0;
    if (c.category === src.category) score += 2;
    score += c.tags.filter((t) => src.tags.includes(t)).length;
    for (const eco of ecosystemsOf(c.text)) if (srcEco.has(eco)) score += 2;
    if (score >= minScore) scored.push({ item: c.item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return [...manual, ...scored.map((x) => x.item)].slice(0, limit);
}

/**
 * Shelf for the listing pages (category browsing): same category only, so a
 * related block never drifts into an unrelated shelf. Empty when the category
 * has nothing public — no expired deals, no 速報.
 */
export function relatedInCategory(
  category: string,
  type: RelatedType,
  limit = 2,
): RelatedItem[] {
  return dynamicRelated(
    { id: `category-${category}`, category, tags: [], title_ja: "" },
    limit,
    { types: [type] },
  );
}

/**
 * Seasonal windows carry no manual related_ids: match on tags + ecosystem only.
 * A shared category is too weak a signal here (every window lists several), and
 * a single incidental tag match is noise, so only scores of 2+ count.
 */
export function relatedForEvent(event: SeasonalEvent, limit = 2): RelatedItem[] {
  return dynamicRelated(
    {
      id: event.id,
      category: "",
      tags: event.tags,
      title_ja: event.title_ja,
    },
    limit,
    { minScore: 2 },
  );
}

// ---------- formatting ----------

const jpy = new Intl.NumberFormat("ja-JP");
export const fmtJPY = (n: number) => `¥${jpy.format(n)}`;

export function valueRangeLabel(deal: Deal): string {
  const { value_min_jpy: min, value_max_jpy: max } = deal;
  if (min == null && max == null) return "金額換算なし";
  if (min != null && max != null) {
    return min === max ? fmtJPY(min) : `${fmtJPY(min)}〜${fmtJPY(max)}`;
  }
  return min != null ? `${fmtJPY(min)}〜` : `〜${fmtJPY(max as number)}`;
}

export const CERTAINTY_LABEL: Record<string, string> = {
  certain: "確実",
  estimated: "見込み",
  lottery: "抽選",
};

/** Short micro-badge shown next to the amount on cards (anti expectation-gap). */
export const CERTAINTY_BADGE: Record<string, string> = {
  certain: "確定",
  estimated: "最大・見込み",
  lottery: "抽選",
};

export const GRADE_LABEL: Record<string, string> = {
  S: "Sランク（最優先）",
  A: "Aランク（おすすめ）",
  B: "Bランク（条件が合えば）",
  C: "Cランク（参考）",
};

/** One-line eligibility tags for cards, derived only from structured data. */
export function eligibilityShort(deal: Deal): string[] {
  const es = deal.eligibility_structured;
  if (!es) return [];
  const tags: string[] = [];
  if (es.new_customer_only === true) tags.push("新規限定");
  for (const req of es.requires ?? []) {
    if (req === "mynumber-card") tags.push("マイナンバー必須");
    else if (req === "carrier:mnp") tags.push("MNP限定");
  }
  const regions = (es.region_codes ?? []).filter((c) => c !== "JP");
  if (regions.length > 0) {
    tags.push(`${regions.map((c) => REGION_LABEL[c] ?? c).join("・")}限定`);
  }
  const h = es.household;
  if (h?.has_child) tags.push("子育て世帯向け");
  if (h?.has_pet) tags.push("ペット世帯向け");
  if (h?.has_car) tags.push("車所有者向け");
  if (h?.homeowner) tags.push("持ち家向け");
  return tags.slice(0, 2);
}

/** GitHub issue-form link for reporting an error on a page. */
export function correctionUrl(pageTitle: string, pagePath: string): string {
  const params = new URLSearchParams({
    template: "correction.yml",
    title: `[誤り報告] ${pageTitle}`,
    page_url: `https://tokupedia.pages.dev${pagePath}`,
  });
  return `https://github.com/robbierui/tokupedia/issues/new?${params}`;
}

export const STATUS_LABEL: Record<string, string> = {
  active: "開催中",
  expired: "終了済み",
  archived: "アーカイブ",
  needs_review: "要再確認",
};

export const DEADLINE_KIND_LABEL: Record<string, string> = {
  entry: "申込締切",
  purchase: "購入締切",
  use: "利用締切",
  grant: "付与予定",
  other: "締切",
  end: "終了",
};

const dateFmt = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
const dateTimeFmt = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : dateFmt.format(d);
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : dateTimeFmt.format(d);
}

/** ISO 8601 timestamp with +09:00 offset, for generated_at fields. */
export function nowJST(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3_600_000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "+09:00");
}

// ---------- eligibility badges ----------

const REGION_LABEL: Record<string, string> = {
  JP: "全国",
  "JP-01": "北海道",
  "JP-04": "宮城県",
  "JP-11": "埼玉県",
  "JP-12": "千葉県",
  "JP-13": "東京都",
  "JP-14": "神奈川県",
  "JP-23": "愛知県",
  "JP-26": "京都府",
  "JP-27": "大阪府",
  "JP-28": "兵庫県",
  "JP-40": "福岡県",
};

const REQUIRES_LABEL: Record<string, string> = {
  "mynumber-card": "マイナンバーカード必須",
  "carrier:mnp": "MNP（乗り換え）",
};

export function eligibilityBadges(deal: Deal): string[] {
  const es = deal.eligibility_structured;
  if (!es) return [];
  const badges: string[] = [];
  for (const code of es.region_codes ?? []) {
    badges.push(`対象地域: ${REGION_LABEL[code] ?? code}`);
  }
  if (es.new_customer_only === true) badges.push("新規限定");
  if (es.new_customer_only === false) badges.push("既存の方も対象");
  for (const req of es.requires ?? []) {
    badges.push(REQUIRES_LABEL[req] ?? req);
  }
  const h = es.household;
  if (h?.has_child) badges.push("子育て世帯向け");
  if (h?.has_pet) badges.push("ペットがいる世帯向け");
  if (h?.has_car) badges.push("車をお持ちの方向け");
  if (h?.homeowner) badges.push("持ち家の方");
  return badges;
}

// ---------- calendar ----------

export interface CalendarEvent {
  deal: Deal;
  at: string;
  kind: string;
  label_ja: string;
}

export function calendarEvents(): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const deal of getDeals()) {
    const seen = new Set<string>();
    for (const dl of deal.deadlines ?? []) {
      if (!dl?.at) continue;
      seen.add(dl.at);
      events.push({
        deal,
        at: dl.at,
        kind: dl.kind ?? "other",
        label_ja: dl.label_ja ?? DEADLINE_KIND_LABEL[dl.kind] ?? "締切",
      });
    }
    if (deal.end_at && !seen.has(deal.end_at)) {
      events.push({ deal, at: deal.end_at, kind: "end", label_ja: "終了" });
    }
  }
  return events.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export function upcomingEvents(limit: number): CalendarEvent[] {
  const now = Date.now();
  return calendarEvents()
    .filter((e) => new Date(e.at).getTime() >= now)
    .slice(0, limit);
}

/** Category visual identity: emoji + tint/deep colors (no image assets). */
export const CATEGORY_VISUAL: Record<string, { emoji: string; tint: string; deep: string }> = {
  "points": { emoji: "🪙", tint: "#FFF7ED", deep: "#C2410C" },
  "money": { emoji: "💴", tint: "#EFF6FF", deep: "#1D4ED8" },
  "telecom-infra": { emoji: "📱", tint: "#F0FDFA", deep: "#0F766E" },
  "shopping-food": { emoji: "🛒", tint: "#FFF1F2", deep: "#BE123C" },
  "travel-leisure": { emoji: "✈️", tint: "#ECFEFF", deep: "#0E7490" },
  "government": { emoji: "🏛️", tint: "#EEF2FF", deep: "#4338CA" },
  "car": { emoji: "🚗", tint: "#F1F5F9", deep: "#334155" },
  "housing": { emoji: "🏠", tint: "#FDF4FF", deep: "#A21CAF" },
  "subscription": { emoji: "🎬", tint: "#F5F3FF", deep: "#6D28D9" },
  "parenting-education": { emoji: "🧸", tint: "#FFF7ED", deep: "#9A3412" },
  "pet": { emoji: "🐾", tint: "#FEFCE8", deep: "#A16207" },
};
export function categoryVisual(id: string) {
  return CATEGORY_VISUAL[id] ?? { emoji: "🏷️", tint: "#F3F4F6", deep: "#4B5563" };
}
