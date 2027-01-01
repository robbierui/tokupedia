#!/usr/bin/env python3
"""Automated verification for SEO and PWA requirements."""
import json
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
dist = ROOT / "apps" / "web" / "dist"

# 1. Sitemap check
tree = ET.parse(dist / "sitemap.xml")
root = tree.getroot()
urls = [
    elem.text
    for elem in root.findall(
        "{http://www.sitemaps.org/schemas/sitemap/0.9}url/{http://www.sitemaps.org/schemas/sitemap/0.9}loc"
    )
]
print(f"Total sitemap URLs: {len(urls)}")
assert any("/deals/" in u for u in urls), "Deals missing from sitemap"
for slug in [
    "pet-insurance",
    "furusato-nozei",
    "points-exchange-route",
    "payment-by-store",
]:
    assert not any(
        f"/guides/{slug}/" in u for u in urls
    ), f"noindex guide {slug} found in sitemap!"
for slug in [
    "cashless-charge-route",
    "credit-card-annual-fee",
    "subscription-cancel",
    "telecom-review",
]:
    assert any(
        f"/guides/{slug}/" in u for u in urls
    ), f"Indexable guide {slug} missing from sitemap!"
print("✓ Sitemap verification passed (noindex guides excluded)")

# 2. robots.txt check
robots = (dist / "robots.txt").read_text()
assert "Sitemap: https://tokupedia.pages.dev/sitemap.xml" in robots
assert "Allow: /" in robots
print("✓ robots.txt verification passed")

# 3. JSON-LD check on deal
deal_soup = BeautifulSoup(
    (dist / "deals" / "cev-ev-subsidy-2027" / "index.html").read_text(),
    "html.parser",
)
deal_jsonld = json.loads(
    deal_soup.find("script", type="application/ld+json").string
)
types = {item["@type"] for item in deal_jsonld["@graph"]}
assert "BreadcrumbList" in types and "Article" in types
print("✓ Deal JSON-LD verification passed")

# 4. JSON-LD check on guide
guide_soup = BeautifulSoup(
    (dist / "guides" / "telecom-review" / "index.html").read_text(),
    "html.parser",
)
guide_jsonld = json.loads(
    guide_soup.find("script", type="application/ld+json").string
)
types = {item["@type"] for item in guide_jsonld["@graph"]}
assert "BreadcrumbList" in types and "Article" in types
print("✓ Guide JSON-LD verification passed")

# 5. OGP image & dimensions check
og = Image.open(ROOT / "apps" / "web" / "public" / "og-image.png")
assert og.size == (1200, 630), f"Invalid OGP size: {og.size}"
print("✓ OGP image 1200x630 verification passed")

# 6. PWA icons check
i192 = Image.open(ROOT / "apps" / "web" / "public" / "icons" / "icon-192.png")
assert i192.size == (192, 192), f"Invalid 192 size: {i192.size}"
i512 = Image.open(ROOT / "apps" / "web" / "public" / "icons" / "icon-512.png")
assert i512.size == (512, 512), f"Invalid 512 size: {i512.size}"
print("✓ PWA icons 192x192 & 512x512 verification passed")

# 7. manifest check
manifest = json.loads((dist / "manifest.webmanifest").read_text())
icon_sizes = [icon.get("sizes") for icon in manifest["icons"]]
assert "192x192" in icon_sizes and "512x512" in icon_sizes
print("✓ Manifest icon registration verification passed")

# 8. verified_at check in git diff
diff = subprocess.check_output(
    ["git", "diff", "HEAD~1", "--", "data/", "content/"]
).decode()
assert "verified_at" not in diff
print("✓ verified_at untouched check passed")
