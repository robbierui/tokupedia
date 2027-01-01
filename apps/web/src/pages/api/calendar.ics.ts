import type { APIRoute } from "astro";
import { calendarResponse } from "../../lib/calendar";

export const GET: APIRoute = () => calendarResponse();
