import type { APIRoute } from "astro";
import { calendarEvents } from "../../lib/data";
import { buildIcs } from "../../lib/ics";

export const GET: APIRoute = () => {
  const content = buildIcs(calendarEvents(), "トクペディア 締切カレンダー");
  return new Response(content, {
    headers: { "Content-Type": "text/calendar; charset=utf-8" },
  });
};
