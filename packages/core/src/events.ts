import type { SeasonalEvent, SeasonalPhase } from "./types";

// Keep this module free of Node dependencies: the web build and tests share it.
const DAY_MS = 86_400_000;
const PHASE_ORDER: Record<SeasonalPhase, number> = { active: 0, lead: 1, upcoming: 2, ended: 3 };

export const SEASONAL_PHASE_LABEL: Record<SeasonalPhase, string> = {
  active: "開催中",
  lead: "予告期間",
  upcoming: "開催前",
  ended: "終了",
};

/** Windows are date-only JST days, so the end date itself is still inside. */
function dayStart(date: string): number {
  return Date.parse(`${date}T00:00:00+09:00`);
}

function dayEnd(date: string): number {
  return Date.parse(`${date}T23:59:59+09:00`);
}

export function seasonalWindow(event: SeasonalEvent): { start: number; end: number } {
  return { start: dayStart(event.window.start), end: dayEnd(event.window.end) };
}

export function seasonalPhase(event: SeasonalEvent, now: Date = new Date()): SeasonalPhase {
  const { start, end } = seasonalWindow(event);
  const at = now.getTime();
  if (at > end) return "ended";
  if (at >= start) return "active";
  const lead = start - Math.max(0, event.lead_days ?? 0) * DAY_MS;
  return at >= lead ? "lead" : "upcoming";
}

export interface SeasonalState {
  event: SeasonalEvent;
  phase: SeasonalPhase;
  /** Days until the window opens; 0 while active, null once ended. */
  days_until_start: number | null;
  /** Days left inside the window; null outside it. */
  days_left: number | null;
}

export function seasonalState(event: SeasonalEvent, now: Date = new Date()): SeasonalState {
  const { start, end } = seasonalWindow(event);
  const at = now.getTime();
  const phase = seasonalPhase(event, now);
  return {
    event,
    phase,
    days_until_start: phase === "ended" ? null : Math.max(0, Math.ceil((start - at) / DAY_MS)),
    days_left: phase === "active" ? Math.max(0, Math.ceil((end - at) / DAY_MS)) : null,
  };
}

/** Running events first, then lead/upcoming soonest first, ended newest first. */
export function seasonalStates(events: SeasonalEvent[], now: Date = new Date()): SeasonalState[] {
  return events
    .map((event) => seasonalState(event, now))
    .sort((a, b) => {
      const order = PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase];
      if (order !== 0) return order;
      const [sa, sb] = [seasonalWindow(a.event).start, seasonalWindow(b.event).start];
      return a.phase === "ended" ? sb - sa : sa - sb;
    });
}

export function activeSeasonalEvents(events: SeasonalEvent[], now: Date = new Date()): SeasonalEvent[] {
  return events.filter((event) => seasonalPhase(event, now) === "active");
}

/** Source ids the patrol should treat as hot right now (active windows only). */
export function promotedSourceIds(events: SeasonalEvent[], now: Date = new Date()): Set<string> {
  return new Set(activeSeasonalEvents(events, now).flatMap((event) => event.sources ?? []));
}

/** Effective patrol tier: a window only ever promotes, never demotes. */
export function effectiveSourceFrequency(
  frequency: string,
  sourceId: string,
  promoted: Set<string>,
): string {
  return promoted.has(sourceId) ? "hot" : frequency;
}
