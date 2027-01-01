import type { APIRoute } from "astro";
import { calendarResponse } from "../../../lib/calendar";
import { CATEGORIES, type CategoryId } from "../../../lib/data";

export function getStaticPaths() {
  return CATEGORIES.map(({ id }) => ({
    params: { category: id },
    props: { category: id },
  }));
}

export const GET: APIRoute<{ category: CategoryId }> = ({ props }) =>
  calendarResponse(props.category);
