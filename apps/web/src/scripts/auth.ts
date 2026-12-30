import { supabase } from "../lib/supabase";

/**
 * Google ログイン + お気に入り同期。
 * - 未ログイン: お気に入りは localStorage のみ（Base.astro の既存スクリプト）
 * - ログイン時: localStorage のお気に入りをクラウドへマージし、以降の変更を同期する
 */
const KEY = "tokupedia:favorites:v1";

type Fav = { id: string; type: string; title: string; url: string; added_at?: string };

function loadLocal(): Fav[] {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
}
function saveLocal(list: Fav[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {}
}

async function syncFavorites(userId: string) {
  const { data, error } = await supabase
    .from("favorites")
    .select("item_type,item_id,title,url,created_at")
    .eq("user_id", userId);
  if (error) return;
  const cloud = new Map<string, Fav>();
  for (const r of data ?? []) {
    cloud.set(r.item_id, {
      id: r.item_id,
      type: r.item_type,
      title: r.title,
      url: r.url,
      added_at: r.created_at,
    });
  }
  const local = loadLocal();
  const toUpload = local.filter((f) => !cloud.has(f.id) && (f.type === "deal" || f.type === "guide"));
  if (toUpload.length) {
    await supabase.from("favorites").upsert(
      toUpload.map((f) => ({
        user_id: userId,
        item_type: f.type,
        item_id: f.id,
        title: f.title,
        url: f.url,
      })),
    );
    for (const f of toUpload) cloud.set(f.id, f);
  }
  saveLocal([...cloud.values()]);
  document.dispatchEvent(new CustomEvent("tokupedia:favorites-changed"));
  // 星マークの表示を更新
  document.querySelectorAll("[data-fav-id]").forEach((btn) => {
    const on = cloud.has(btn.getAttribute("data-fav-id") || "");
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    const label = btn.querySelector("[data-fav-label]");
    if (label) label.textContent = on ? "お気に入り済み" : "お気に入り";
  });
}

function renderAuth(user: { email?: string; user_metadata?: Record<string, string> } | null) {
  const slot = document.getElementById("auth-slot");
  if (!slot) return;
  slot.innerHTML = "";
  if (!user) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "auth-btn";
    btn.textContent = "Googleでログイン";
    btn.addEventListener("click", async () => {
      await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: location.origin + location.pathname },
      });
    });
    slot.appendChild(btn);
    return;
  }
  const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email || "ログイン中";
  const avatar = user.user_metadata?.avatar_url || user.user_metadata?.picture;
  const wrap = document.createElement("span");
  wrap.className = "auth-user";
  if (avatar) {
    const img = document.createElement("img");
    img.src = avatar;
    img.alt = "";
    img.width = 26;
    img.height = 26;
    img.referrerPolicy = "no-referrer";
    wrap.appendChild(img);
  }
  const span = document.createElement("span");
  span.className = "auth-name";
  span.textContent = name;
  wrap.appendChild(span);
  const out = document.createElement("button");
  out.type = "button";
  out.className = "auth-btn ghost";
  out.textContent = "ログアウト";
  out.addEventListener("click", async () => {
    await supabase.auth.signOut();
    location.reload();
  });
  wrap.appendChild(out);
  slot.appendChild(wrap);
}

let currentUserId: string | null = null;

supabase.auth.getSession().then(({ data }) => {
  const user = data.session?.user ?? null;
  currentUserId = user?.id ?? null;
  renderAuth(user);
  if (user) void syncFavorites(user.id);
  document.dispatchEvent(new CustomEvent("tokupedia:auth", { detail: { user } }));
});

supabase.auth.onAuthStateChange((_event, session) => {
  const user = session?.user ?? null;
  if ((user?.id ?? null) !== currentUserId) {
    currentUserId = user?.id ?? null;
    renderAuth(user);
    if (user) void syncFavorites(user.id);
    document.dispatchEvent(new CustomEvent("tokupedia:auth", { detail: { user } }));
  }
});

// ログイン中の星マーク変更をクラウドへ反映（localStorage は既存スクリプトが更新済み）
document.addEventListener("click", (ev) => {
  if (!currentUserId) return;
  const btn = (ev.target as HTMLElement).closest("[data-fav-id]");
  if (!btn) return;
  const id = btn.getAttribute("data-fav-id") || "";
  const type = btn.getAttribute("data-fav-type") || "";
  // 既存スクリプトの localStorage 更新後に判定する
  setTimeout(async () => {
    const exists = loadLocal().some((f) => f.id === id);
    if (exists && (type === "deal" || type === "guide")) {
      await supabase.from("favorites").upsert({
        user_id: currentUserId,
        item_type: type,
        item_id: id,
        title: btn.getAttribute("data-fav-title") || id,
        url: btn.getAttribute("data-fav-url") || location.pathname,
      });
    } else {
      await supabase
        .from("favorites")
        .delete()
        .eq("user_id", currentUserId)
        .eq("item_id", id);
    }
  }, 0);
});
