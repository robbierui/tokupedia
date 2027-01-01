import { SITE_URL, calendarEvents, categoryLabel, dealUrl, type CategoryId } from "./data";

/** UTC timestamp in iCalendar basic format: 20270101T000000Z */
function icsTime(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escapeText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Fold long lines to <=75 octets (RFC 5545), without splitting UTF-8. */
function foldLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + n > limit) {
      parts.push(current);
      current = ch;
      bytes = n;
    } else {
      current += ch;
      bytes += n;
    }
  }
  parts.push(current);
  return parts.join("\r\n ");
}

export function calendarResponse(category?: CategoryId): Response {
  const stamp = icsTime(new Date());
  const name = category ? `トクペディア ${categoryLabel(category)}` : "トクペディア 締切カレンダー";
  const events = calendarEvents().filter((e) =>
    (!category || e.deal.category === category) && Number.isFinite(Date.parse(e.at))
  );
  const publish = !category && events.length > 0;
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tokupedia//tokupedia//JA",
    "CALSCALE:GREGORIAN",
    // Category subscriptions are calendar snapshots, not iTIP scheduling messages.
    ...(publish ? ["METHOD:PUBLISH"] : []),
    `X-WR-CALNAME:${escapeText(name)}`,
    "X-WR-TIMEZONE:Asia/Tokyo",
  ];
  // RFC 5545 requires a component even when the feed has no events.
  if (!publish) {
    lines.push(
      "BEGIN:VTIMEZONE",
      "TZID:Asia/Tokyo",
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      "TZOFFSETFROM:+0900",
      "TZOFFSETTO:+0900",
      "TZNAME:JST",
      "END:STANDARD",
      "END:VTIMEZONE",
    );
  }
  for (const e of events) {
    const start = new Date(e.at);
    const end = new Date(start.getTime() + 3_600_000);
    const url = `${SITE_URL}${dealUrl(e.deal)}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.deal.id}-${e.kind}-${icsTime(start)}@tokupedia`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsTime(start)}`,
      `DTEND:${icsTime(end)}`,
      `SUMMARY:${escapeText(`【${e.label_ja}】${e.deal.title_ja}`)}`,
      `DESCRIPTION:${escapeText(`${e.deal.summary_ja}\n${url}`)}`,
      `URL:${url}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return new Response(lines.map(foldLine).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/calendar; charset=utf-8" },
  });
}
