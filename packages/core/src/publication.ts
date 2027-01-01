import type { Deal, DealStatus } from "./types";

// Keep this module free of Node dependencies for the Worker and favorites page.
export function deadlineState(end: number | null, now: number) {
  const remaining = end == null ? null : end - now;
  return {
    is_expired: remaining != null && remaining < 0,
    days_left: remaining == null ? null : Math.max(0, Math.ceil(remaining / 86_400_000)),
  };
}

type DealInput = Partial<Pick<Deal, "status" | "end_at">> & { effective_status?: DealStatus };

export function dealState(deal: DealInput, now = new Date()) {
  const end = deal.end_at ? Date.parse(deal.end_at) : null;
  const valid = end == null || Number.isFinite(end);
  const timing = deadlineState(valid ? end : null, now.getTime());
  // Cached API snapshots can expire between builds. Respect manual overrides.
  const status = deal.status && deal.status !== "active"
    ? deal.status
    : deal.effective_status ?? "active";
  const effective_status = status === "active" && timing.is_expired ? "expired" : status;
  return {
    ...timing,
    effective_status,
    is_public: valid && effective_status === "active",
  };
}

export function dealStatus(deal: Deal, now = new Date()): DealStatus {
  return dealState(deal, now).effective_status;
}
