import type { CategoryId } from "./categories";

export const SCHEMA_VERSION = 1;

export type ContentType = "deal" | "guide" | "calendar" | "reference";
export type Grade = "S" | "A" | "B" | "C";
/** Manual lifecycle flag stored in data. `expired` is derived from end_at, never stored. */
export type DealManualStatus = "active" | "archived" | "needs_review";
export type DealStatus = DealManualStatus | "expired";
export type GuideStatus = "draft" | "published" | "archived" | "needs_review";
export type VerificationStatus = "pending" | "verified" | "rejected";
export type DeadlineKind = "entry" | "purchase" | "use" | "grant" | "other";
export type ValueCertainty = "certain" | "estimated" | "lottery";

export interface Deadline {
  kind: DeadlineKind;
  /** ISO 8601 datetime with +09:00 offset */
  at: string;
  label_ja?: string;
}

/** Machine-judgeable eligibility, for AI assistants matching an owner's profile. */
export interface EligibilityStructured {
  /** ISO 3166-2:JP codes, e.g. ["JP"] nationwide, ["JP-13"] Tokyo. Empty = unknown. */
  region_codes: string[];
  /** true = new customers only, false = existing customers OK, null = unknown */
  new_customer_only: boolean | null;
  /** e.g. "card:rakuten-card", "carrier:mnp", "account:rakuten-bank", "mynumber-card" */
  requires: string[];
  household?: {
    has_child?: boolean;
    has_pet?: boolean;
    has_car?: boolean;
    homeowner?: boolean;
  } | null;
}

export interface BaseContent {
  schema_version: number;
  id: string;
  type: ContentType;
  title_ja: string;
  summary_ja: string;
  category: CategoryId;
  tags: string[];
  source_urls: string[];
  verification_status: VerificationStatus;
  /** ISO date (JST). Optional while verification_status is pending. */
  verified_at?: string;
  verified_by?: string;
  created_at: string; // ISO datetime with +09:00
  updated_at: string; // ISO datetime with +09:00
  risk_notes?: string[];
  related_ids?: string[];
}

export interface Deal extends BaseContent {
  type: "deal";
  merchant: string;
  /** Derived by the loader for keyword search across former tag spellings. */
  search_keywords?: string[];
  /** Optional: community submissions may be ungraded until verified. */
  grade?: Grade;
  /** JPY value range; null = not calculable (never fabricate). */
  value_min_jpy: number | null;
  value_max_jpy: number | null;
  required_spend_jpy: number | null;
  certainty: ValueCertainty;
  start_at?: string; // ISO datetime with +09:00
  end_at?: string;
  deadlines: Deadline[];
  region: string; // 全国 / 都道府県 / 市区町村 (display text)
  eligibility: string[]; // human-readable conditions
  eligibility_structured: EligibilityStructured;
  steps: string[];
  /** Stored manual flag; use dealStatus() for the effective status. */
  status: DealManualStatus;
  /**
   * ISO datetime with +09:00. While verification_status is pending the deal is
   * shown only in the 速報 section, and it leaves that section once this passes.
   */
  verification_due_at?: string;
}

/** Date-only window in JST. The end date is inclusive (23:59:59). */
export interface SeasonalWindow {
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
}

/** certain = 日程確定 / estimated = 過去年の傾向からの見込み */
export type SeasonalCertainty = "certain" | "estimated";

/** A shopping season (初売り・楽天スーパーSALE・ふるさと納税の駆け込み etc.). */
export interface SeasonalEvent {
  id: string;
  title_ja: string;
  summary_ja: string;
  window: SeasonalWindow;
  /** Days before the window opens when the event enters the lead (予告) phase. */
  lead_days: number;
  certainty: SeasonalCertainty;
  categories: CategoryId[];
  /** Canonical deal tags (deal-tags.json); defaults for 予告 drafts. */
  tags: string[];
  /** data/sources.yaml ids promoted to the hot tier while the window is open. */
  sources: string[];
  draft_ids?: string[];
  notes_ja?: string[];
}

export interface SeasonalCalendar {
  schema_version: number;
  events: SeasonalEvent[];
}

/** upcoming = 開催前 / lead = 予告期間 / active = 開催期間内 / ended = 終了 */
export type SeasonalPhase = "upcoming" | "lead" | "active" | "ended";

export interface Guide extends BaseContent {
  type: "guide";
  status: GuideStatus;
  /** True while high-risk unverified figures remain: emit robots noindex. */
  noindex?: boolean;
}

export { dealStatus } from "./publication";

export function isUpcoming(deal: Deal, now: Date = new Date()): boolean {
  return !!deal.start_at && new Date(deal.start_at).getTime() > now.getTime();
}
