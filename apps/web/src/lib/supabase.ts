import { createClient } from "@supabase/supabase-js";

/** Supabase 公開設定。anon key は公開前提のキーで、アクセス制御は RLS が行う。 */
export const SUPABASE_URL = "https://ibrcwljeaapqkzbywkwo.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlicmN3bGplYWFwcWt6Ynl3a3dvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg2MTc0MTYsImV4cCI6MjExNDE5MzQxNn0.pU2w1YU2vx0xcw-eFcdlkOhB6vT_PE_YqgQ2GnHxRP8";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
