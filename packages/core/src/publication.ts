import type { Deal, DealStatus } from "./types";

/**
 * 速報 (flash) surface rules. Pending records are unverified, so they are
 * kept out of the public set and shown only in the flash section. Financial
 * products never go to flash: money-category deals and anything tagged as a
 * credit card, because a wrong fee/reward figure is costly to the reader.
 */
export const FLASH_EXCLUDED_CATEGORIES: readonly string[] = ["money"];
export const FLASH_EXCLUDED_TAGS: readonly string[] = ["クレジットカード"];

// Keep this module free of Node dependencies for the Worker and favorites page.
export function deadlineState(end: number | null, now: number) {
  const remaining = end == null ? null : end - now;
  return {
    is_expired: remaining != null && remaining < 0,
    days_left: remaining == null ? null : Math.max(0, Math.ceil(remaining / 86_400_000)),
  };
}

type DealInput = Partial<
  Pick<Deal, "status" | "end_at" | "category" | "tags" | "verification_status" | "verification_due_at">
> & { effective_status?: DealStatus };

/** Financial/credit-card offers are out of scope for the flash section. */
export function isFlashExcluded(deal: Pick<DealInput, "category" | "tags">): boolean {
  if (deal.category != null && FLASH_EXCLUDED_CATEGORIES.includes(deal.category)) return true;
  return (deal.tags ?? []).some((tag) => FLASH_EXCLUDED_TAGS.includes(tag));
}

export function dealState(deal: DealInput, now = new Date()) {
  const end = deal.end_at ? Date.parse(deal.end_at) : null;
  const valid = end == null || Number.isFinite(end);
  const timing = deadlineState(valid ? end : null, now.getTime());
  // Cached API snapshots can expire between builds. Respect manual overrides.
  const status = deal.status && deal.status !== "active"
    ? deal.status
    : deal.effective_status ?? "active";
  const effective_status = status === "active" && timing.is_expired ? "expired" : status;
  // Missing verification means unverified, the same default the loader uses.
  const pending = (deal.verification_status ?? "pending") === "pending";
  const due = deal.verification_due_at ? Date.parse(deal.verification_due_at) : null;
  const verification_overdue = due != null && Number.isFinite(due) && due < now.getTime();
  const running = valid && effective_status === "active";
  return {
    ...timing,
    effective_status,
    verification_overdue,
    is_public: running && !pending,
    // Flash: still running, unverified, verification window open, not financial.
    is_flash: running && pending && !verification_overdue && !isFlashExcluded(deal),
  };
}

export function dealStatus(deal: Deal, now = new Date()): DealStatus {
  return dealState(deal, now).effective_status;
}
