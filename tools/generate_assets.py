#!/usr/bin/env python3
"""Generate PWA icons (192x192, 512x512) and OGP image (1200x630) for Tokupedia."""
import pathlib
import sys

try:
    import cairosvg
except ImportError:
    sys.exit("cairosvg is required: pip install cairosvg")

ROOT = pathlib.Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "apps" / "web" / "public" / "icons"
PUBLIC_DIR = ROOT / "apps" / "web" / "public"


def generate_pwa_icons():
    svg_path = ICONS_DIR / "icon.svg"
    print(f"Generating PWA icons from {svg_path}...")
    cairosvg.svg2png(
        url=str(svg_path),
        write_to=str(ICONS_DIR / "icon-192.png"),
        output_width=192,
        output_height=192,
    )
    cairosvg.svg2png(
        url=str(svg_path),
        write_to=str(ICONS_DIR / "icon-512.png"),
        output_width=512,
        output_height=512,
    )
    print("✓ PWA icons generated: icon-192.png, icon-512.png")


def generate_og_image():
    out_path = PUBLIC_DIR / "og-image.png"
    print(f"Generating OGP image to {out_path}...")
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f766e"/>
      <stop offset="50%" stop-color="#115e59"/>
      <stop offset="100%" stop-color="#042f2e"/>
    </linearGradient>
    <linearGradient id="cardBg" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.03"/>
    </linearGradient>
    <radialGradient id="glow" cx="85%" cy="20%" r="55%">
      <stop offset="0%" stop-color="#2dd4bf" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#0f766e" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="15%" cy="85%" r="50%">
      <stop offset="0%" stop-color="#f97316" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#0f766e" stop-opacity="0"/>
    </radialGradient>
    <filter id="shadow" x="-10%" y="-10%" width="130%" height="130%">
      <feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#000000" flood-opacity="0.35"/>
    </filter>
  </defs>

  <!-- Background -->
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect width="1200" height="630" fill="url(#glow2)"/>

  <!-- Subtle grid/accents -->
  <g stroke="#ffffff" stroke-opacity="0.05" stroke-width="1">
    <line x1="80" y1="0" x2="80" y2="630"/>
    <line x1="1120" y1="0" x2="1120" y2="630"/>
    <line x1="0" y1="80" x2="1200" y2="80"/>
    <line x1="0" y1="550" x2="1200" y2="550"/>
  </g>

  <!-- Watermark coin symbol on the right -->
  <text x="1000" y="440" font-size="280" opacity="0.08" text-anchor="middle" font-family="'Noto Sans CJK JP', sans-serif">🪙</text>

  <!-- Main Content Container -->
  <g transform="translate(100, 100)">
    <!-- Header with Icon and Brand -->
    <g transform="translate(0, 0)">
      <!-- App Icon Box -->
      <g filter="url(#shadow)">
        <rect width="130" height="130" rx="30" fill="#0d9488" stroke="#5eead4" stroke-width="3" stroke-opacity="0.5"/>
        <g stroke="#ffffff" stroke-width="10" stroke-linecap="round" fill="none">
          <path d="M37 32 L65 65 L93 32"/>
          <path d="M65 65 L65 102"/>
          <path d="M44 74 L86 74"/>
          <path d="M44 88 L86 88"/>
        </g>
      </g>

      <!-- Brand Names -->
      <text x="160" y="65" font-family="'Noto Sans CJK JP', sans-serif" font-size="52" font-weight="900" fill="#ffffff" letter-spacing="1">トクペディア</text>
      <text x="162" y="105" font-family="'Inter', sans-serif" font-size="24" font-weight="800" fill="#fb923c" letter-spacing="5">TOKUPEDIA</text>
    </g>

    <!-- Catchphrase Title -->
    <text x="0" y="220" font-family="'Noto Sans CJK JP', sans-serif" font-size="44" font-weight="800" fill="#ffffff" letter-spacing="-0.5">
      日本在住者向けお得情報とくらしの攻略
    </text>

    <!-- Subtitle description -->
    <text x="0" y="275" font-family="'Noto Sans CJK JP', sans-serif" font-size="24" font-weight="500" fill="#ccfbf1" letter-spacing="0.2">
      期限のあるキャンペーン・定番攻略ガイド・締切カレンダーを整理したオープンソース
    </text>

    <!-- Feature Pillars Cards -->
    <g transform="translate(0, 325)">
      <!-- Pill 1 -->
      <g>
        <rect width="310" height="54" rx="27" fill="url(#cardBg)" stroke="#2dd4bf" stroke-width="1.5" stroke-opacity="0.4"/>
        <text x="32" y="35" font-family="'Noto Sans CJK JP', sans-serif" font-size="19" font-weight="700" fill="#ffffff">
          ✓ 公式ソース・確認日つき
        </text>
      </g>
      <!-- Pill 2 -->
      <g transform="translate(330, 0)">
        <rect width="280" height="54" rx="27" fill="url(#cardBg)" stroke="#2dd4bf" stroke-width="1.5" stroke-opacity="0.4"/>
        <text x="30" y="35" font-family="'Noto Sans CJK JP', sans-serif" font-size="19" font-weight="700" fill="#ffffff">
          ✓ 広告・アフィリエイトなし
        </text>
      </g>
      <!-- Pill 3 -->
      <g transform="translate(630, 0)">
        <rect width="280" height="54" rx="27" fill="url(#cardBg)" stroke="#2dd4bf" stroke-width="1.5" stroke-opacity="0.4"/>
        <text x="30" y="35" font-family="'Noto Sans CJK JP', sans-serif" font-size="19" font-weight="700" fill="#ffffff">
          ✓ 条件判定・AIアシスタント対応
        </text>
      </g>
    </g>
  </g>

  <!-- Bottom URL Bar -->
  <g transform="translate(100, 565)">
    <line x1="0" y1="0" x2="1000" y2="0" stroke="#ffffff" stroke-opacity="0.15" stroke-width="1"/>
    <text x="0" y="30" font-family="'Inter', sans-serif" font-size="18" font-weight="600" fill="#99f6e4">tokupedia.pages.dev</text>
    <text x="1000" y="30" text-anchor="end" font-family="'Noto Sans CJK JP', sans-serif" font-size="16" font-weight="500" fill="#99f6e4" fill-opacity="0.8">ポイ活・お金・通信・外食・行政・くらしの知恵</text>
  </g>
</svg>
"""
    cairosvg.svg2png(
        bytestring=svg.encode("utf-8"),
        write_to=str(out_path),
        output_width=1200,
        output_height=630,
    )
    print("✓ OGP image generated: og-image.png (1200x630)")


if __name__ == "__main__":
    generate_pwa_icons()
    generate_og_image()
