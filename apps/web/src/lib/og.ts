/**
 * Dynamic OG images (style A: white info card, teal top bar, orange amount).
 * Rendered at build time with satori (layout -> SVG) + resvg (SVG -> PNG),
 * one 1200x630 PNG per deal/guide under /og/{deals,guides}/{slug}.png.
 *
 * Fonts: Noto Sans CJK JP (OFL) is downloaded once per build into the OS
 * temp dir instead of being committed (17MB per weight). If the download
 * or rendering fails, the endpoint falls back to the static /og.png so a
 * font/network hiccup never breaks the deploy.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { categoryLabel, type Deal, type Guide } from "./data";

const FONT_BASE =
  "https://raw.githubusercontent.com/notofonts/noto-cjk/main/Sans/OTF/Japanese";
const FONT_FILES = [
  { file: "NotoSansCJKjp-Regular.otf", weight: 400 },
  { file: "NotoSansCJKjp-Bold.otf", weight: 700 },
] as const;

let fontsPromise: Promise<{ name: string; data: Buffer; weight: 400 | 700; style: "normal" }[]> | undefined;

function loadFonts() {
  fontsPromise ??= (async () => {
    const dir = join(tmpdir(), "tokupedia-og-fonts");
    mkdirSync(dir, { recursive: true });
    return Promise.all(
      FONT_FILES.map(async ({ file, weight }) => {
        const cache = join(dir, file);
        if (!existsSync(cache)) {
          const res = await fetch(`${FONT_BASE}/${file}`);
          if (!res.ok) throw new Error(`font download ${file}: HTTP ${res.status}`);
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length < 1_000_000) throw new Error(`font download ${file}: too small`);
          writeFileSync(cache, buf);
        }
        return { name: "Noto Sans JP", data: readFileSync(cache), weight, style: "normal" as const };
      }),
    );
  })();
  return fontsPromise;
}

// Minimal element helper for satori (no JSX in this codebase).
type El = { type: string; props: Record<string, unknown> };
const h = (style: Record<string, unknown>, children: unknown): El => ({
  type: "div",
  props: { style: { display: "flex", ...style }, children },
});

const TEAL = "#0F766E";
const ORANGE = "#EA580C";
const INK = "#111827";
const MUTED = "#64748B";
const RED = "#DC2626";
const GRADE_BG: Record<string, string> = {
  S: "#18181B",
  A: ORANGE,
  B: TEAL,
  C: "#94A3B8",
};

function titleSize(title: string): number {
  const n = [...title].length;
  if (n <= 26) return 66;
  if (n <= 38) return 58;
  if (n <= 54) return 50;
  return 44;
}

function card(opts: {
  badge: string;
  badgeBg: string;
  badgeColor?: string;
  category: string;
  title: string;
  big: string;
  bigColor?: string;
  sub?: string;
  footerLeft: string;
  footerColor?: string;
}): El {
  return h(
    {
      width: 1200,
      height: 630,
      backgroundColor: "#F4F6F8",
      padding: 40,
      fontFamily: "Noto Sans JP",
    },
    h(
      {
        flexDirection: "column",
        width: "100%",
        height: "100%",
        backgroundColor: "#FFFFFF",
        borderRadius: 24,
        overflow: "hidden",
      },
      [
        h({ height: 14, backgroundColor: TEAL }, ""),
        h(
          {
            flexDirection: "column",
            flexGrow: 1,
            padding: "36px 56px 40px",
            justifyContent: "space-between",
          },
          [
            h({ alignItems: "center", gap: 24 }, [
              h(
                {
                  backgroundColor: opts.badgeBg,
                  color: opts.badgeColor ?? "#FFFFFF",
                  fontSize: 34,
                  fontWeight: 700,
                  padding: "8px 22px",
                  borderRadius: 12,
                },
                opts.badge,
              ),
              h({ color: TEAL, fontSize: 36, fontWeight: 700 }, opts.category),
            ]),
            h(
              {
                color: INK,
                fontSize: titleSize(opts.title),
                fontWeight: 700,
                lineHeight: 1.28,
              },
              opts.title,
            ),
            h({ alignItems: "flex-end", gap: 28 }, [
              h(
                {
                  color: opts.bigColor ?? ORANGE,
                  fontSize:
                    opts.big.length > 18 ? 48 : opts.big.length > 12 ? 60 : opts.big.length > 9 ? 76 : 96,
                  fontWeight: 700,
                  lineHeight: 1.05,
                },
                opts.big,
              ),
              ...(opts.sub
                ? [h({ color: TEAL, fontSize: 40, fontWeight: 700, paddingBottom: 12 }, opts.sub)]
                : []),
            ]),
            h({ justifyContent: "space-between", alignItems: "flex-end" }, [
              h(
                { color: opts.footerColor ?? RED, fontSize: 38, fontWeight: 700 },
                opts.footerLeft,
              ),
              h({ color: TEAL, fontSize: 36, fontWeight: 700 }, "トクペディア"),
            ]),
          ],
        ),
      ],
    ),
  );
}

async function render(el: El): Promise<Buffer> {
  const fonts = await loadFonts();
  const svg = await satori(el as never, { width: 1200, height: 630, fonts });
  return Buffer.from(new Resvg(svg).render().asPng());
}

function fallbackPng(): Buffer {
  for (const p of [
    join(process.cwd(), "public/og.png"),
    join(process.cwd(), "apps/web/public/og.png"),
  ]) {
    if (existsSync(p)) return readFileSync(p);
  }
  throw new Error("fallback og.png not found");
}

async function renderOrFallback(el: El): Promise<Buffer> {
  try {
    return await render(el);
  } catch (err) {
    console.warn("[og] render failed, using static og.png:", err);
    return fallbackPng();
  }
}

const jpy = new Intl.NumberFormat("ja-JP");

function dealAmount(deal: Deal): { big: string; sub?: string } {
  const { value_min_jpy: min, value_max_jpy: max } = deal;
  if (min == null && max == null) return { big: "お得情報" };
  if (min != null && max != null && min !== max) {
    return { big: `¥${jpy.format(min)}〜${jpy.format(max)}`, sub: "相当" };
  }
  if (min == null && max != null) return { big: `最大¥${jpy.format(max)}`, sub: "相当" };
  const v = (min ?? max) as number;
  return { big: `¥${jpy.format(v)}`, sub: "相当" };
}

function deadlineLabel(deal: Deal): string {
  if (deal.end_at) {
    const d = new Date(deal.end_at);
    if (!Number.isNaN(d.getTime())) {
      const md = new Intl.DateTimeFormat("ja-JP", {
        timeZone: "Asia/Tokyo",
        month: "numeric",
        day: "numeric",
      }).format(d);
      return `締切 ${md}まで`;
    }
  }
  return deal.merchant ? `${deal.merchant}` : "公式ソース確認済み";
}

export function dealOgPng(deal: Deal): Promise<Buffer> {
  const pending = deal.verification_status === "pending";
  const grade = deal.grade ?? "C";
  const { big, sub } = dealAmount(deal);
  return renderOrFallback(
    card({
      badge: pending ? "要確認" : `${grade}ランク`,
      badgeBg: pending ? "#94A3B8" : (GRADE_BG[grade] ?? TEAL),
      badgeColor: !pending && grade === "S" ? "#FBBF24" : "#FFFFFF",
      category: categoryLabel(deal.category),
      title: deal.title_ja,
      big,
      sub: deal.certainty === "lottery" ? "抽選" : sub,
      footerLeft: deadlineLabel(deal),
      footerColor: deal.end_at ? RED : MUTED,
    }),
  );
}

export function guideOgPng(guide: Guide): Promise<Buffer> {
  const keywords = (guide.tags ?? []).slice(0, 3).join("・");
  return renderOrFallback(
    card({
      badge: "攻略ガイド",
      badgeBg: TEAL,
      category: categoryLabel(guide.category),
      title: guide.title_ja,
      big: keywords || "くらしの攻略",
      bigColor: TEAL,
      footerLeft: "公式ソース・確認日つき",
      footerColor: MUTED,
    }),
  );
}
