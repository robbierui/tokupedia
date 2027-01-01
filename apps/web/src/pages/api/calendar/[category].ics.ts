import type { APIRoute, GetStaticPaths } from "astro";
import { CATEGORIES } from "@tokupedia/core";
import { calendarEvents } from "../../../lib/data";
import { buildIcs } from "../../../lib/ics";

export const getStaticPaths: GetStaticPaths = () =>
  CATEGORIES.map((cat) => ({
    params: { category: cat.id },
    props: { category: cat },
  }));

export const GET: APIRoute = ({ props }) => {
  const { category } = props as { category: (typeof CATEGORIES)[number] };
  const events = calendarEvents().filter((e) => e.deal.category === category.id);
  const content = buildIcs(events, `トクペディア 締切カレンダー（${category.label_ja}）`);
  return new Response(content, {
    headers: { "Content-Type": "text/calendar; charset=utf-8" },
  });
};
