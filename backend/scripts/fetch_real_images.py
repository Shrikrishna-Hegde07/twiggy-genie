"""Fetch genuine, openly-licensed real food photographs from Wikimedia Commons API.

Downloads verified CC0 / CC BY / CC BY-SA / Public Domain photographs into
frontend/public/images/ and records complete author + license + source URL
attribution in:
  - data/media/image_manifest.json
  - frontend/public/images/ATTRIBUTION.json

Zero AI-generated images. Zero scraped proprietary sites. No two distinct
base dishes share the same photograph.
"""

from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
IMAGES_DIR = REPO_ROOT / "frontend" / "public" / "images"
DISHES_DIR = IMAGES_DIR / "dishes"
RESTAURANTS_DIR = IMAGES_DIR / "restaurants"
CATEGORIES_DIR = IMAGES_DIR / "categories"
MANIFEST_PATH = REPO_ROOT / "data" / "media" / "image_manifest.json"
ATTR_PATH = IMAGES_DIR / "ATTRIBUTION.json"

USER_AGENT = "TwiggyGenieFoodApp/1.0 (https://github.com/Shrikrishna-Hegde07/twiggy-genie; educational-hackathon)"

ALLOWED_LICENSES = ("cc0", "cc by", "cc-by", "public domain", "pd")
BANNED_TITLE_TOKENS = (
    "logo", "icon", "map", "diagram", "chart", "menu", "sign", "poster",
    "packaging", "packet", "wrapper", "box", "flag", "painting", "drawing",
    "illustration", "stamp", "coin", "newspaper", "book", "advertisement",
    "collage", "svg", "wiki", "restaurant interior", "facade", "building",
    "street view", "buffet sign", "price", "receipt",
)

# Tailored Wikimedia Commons search terms for all 46 exact dataset base dishes
DISH_SEARCH_QUERIES: dict[str, list[str]] = {
    "Aloo Paratha": ["Aloo paratha Indian flatbread", "Aloo paratha butter"],
    "Bhel Puri": ["Bhel puri Indian chaat", "Bhelpuri Mumbai"],
    "Butter Chicken": ["Butter chicken murgh makhani", "Butter chicken naan"],
    "Chettinad Chicken": ["Chettinad chicken curry", "Chicken Chettinad"],
    "Chicken Kathi Roll": ["Kathi roll chicken", "Kati roll Kolkata"],
    "Chilli Paneer": ["Chilli paneer Indian Chinese", "Chili paneer"],
    "Chocolate Brownie": ["Chocolate brownie dessert", "Brownie chocolate cake"],
    "Chole Bhature": ["Chole bhature", "Chana bhatura"],
    "Crab Masala": ["Crab masala curry Indian", "Crab curry Indian"],
    "Dabeli": ["Kutchi dabeli", "Dabeli Gujarat"],
    "Dal Makhani": ["Dal makhani", "Dal makhani bowl"],
    "Egg Biryani": ["Egg biryani", "Anda biryani"],
    "Egg Fried Rice": ["Egg fried rice bowl", "Fried rice egg"],
    "Fish Fry": ["Indian fish fry masala", "Rava fish fry"],
    "Fruit Custard": ["Fruit custard dessert", "Custard fresh fruits bowl"],
    "Grilled Chicken Bowl": ["Grilled chicken salad bowl", "Chicken grain bowl"],
    "Gulab Jamun": ["Gulab jamun", "Gulab jamun syrup"],
    "Hyderabadi Chicken Biryani": ["Hyderabadi chicken biryani", "Chicken dum biryani"],
    "Idli Sambar": ["Idli sambar chutney", "Idli sambhar"],
    "Jeera Rice": ["Jeera rice cumin", "Zeera rice Indian"],
    "Kadai Paneer": ["Kadai paneer", "Karahi paneer"],
    "Kung Pao Chicken": ["Kung pao chicken", "Kung Pao chicken dish"],
    "Lemon Rice": ["Lemon rice South Indian", "Chitranna lemon rice"],
    "Masala Dosa": ["Masala dosa chutney", "Masala dosa"],
    "Medu Vada": ["Medu vada sambar", "Medu vada"],
    "Millet Khichdi": ["Khichdi Indian bowl", "Moong dal khichdi"],
    "Mutton Biryani": ["Mutton biryani", "Lamb biryani Indian"],
    "Mysore Masala Dosa": ["Mysore masala dosa", "Mysore dosa"],
    "Paneer Biryani": ["Paneer biryani", "Paneer dum biryani"],
    "Paneer Butter Masala": ["Paneer butter masala", "Paneer makhani"],
    "Paneer Tikka Salad": ["Paneer tikka skewers", "Paneer tikka salad"],
    "Pani Puri": ["Pani puri golgappa", "Panipuri Indian street food"],
    "Pav Bhaji": ["Pav bhaji Mumbai", "Pav bhaji butter"],
    "Peanut Chikki": ["Peanut chikki", "Groundnut chikki"],
    "Prawn Curry": ["Prawn curry Indian", "Shrimp curry masala"],
    "Quinoa Salad": ["Quinoa salad bowl", "Fresh quinoa salad"],
    "Rasmalai": ["Rasmalai dessert", "Ras malai saffron"],
    "Rava Upma": ["Rava upma South Indian", "Upma breakfast"],
    "Rogan Josh": ["Rogan josh", "Kashmiri rogan josh"],
    "Schezwan Fried Rice": ["Schezwan fried rice", "Spicy fried rice bowl"],
    "Sprouts Chaat": ["Sprouts chaat Indian", "Moong sprout salad"],
    "Vada Pav": ["Vada pav Mumbai", "Vada pav chutney"],
    "Veg Dum Biryani": ["Vegetable biryani", "Veg biryani Indian"],
    "Veg Hakka Noodles": ["Hakka noodles vegetable", "Chow mein noodles Indian"],
    "Veg Manchurian": ["Veg manchurian", "Vegetable manchurian"],
    "Veg Thali": ["Indian vegetarian thali", "South Indian thali meal"],
}

CATEGORY_QUERIES: dict[str, list[str]] = {
    "Biryani": ["Hyderabadi biryani pot saffron"],
    "South Indian": ["South Indian breakfast dosa idli banana leaf"],
    "North Indian": ["North Indian curry naan dal"],
    "Chinese": ["Indo Chinese noodles fried rice wok"],
    "Street Food": ["Indian street food chaat platter"],
    "Healthy": ["Healthy salad grain bowl avocado"],
    "Desserts": ["Indian sweets mithai dessert platter"],
    "Seafood": ["Seafood curry platter prawns fish"],
}

# Fetch distinct restaurant-level food photography pools per cuisine so
# restaurants in any city never repeat the exact same thumbnail.
RESTAURANT_POOL_QUERIES: dict[str, list[str]] = {
    "Biryani": ["biryani rice bowl Indian", "dum biryani chicken", "vegetable biryani saffron", "mutton biryani raita"],
    "South Indian": ["dosa chutney South Indian", "idli vada sambar", "uttapam South Indian", "appam stew Kerala"],
    "North Indian": ["butter naan paneer curry", "tandoori platter Indian", "chole kulche Indian", "dal tadka jeera rice"],
    "Chinese": ["fried rice wok Asian", "hakka noodles vegetables", "manchurian balls sauce", "dumplings momos platter"],
    "Street Food": ["samosa chutney Indian", "pani puri chaat", "pav bhaji butter", "aloo tikki chaat"],
    "Healthy": ["quinoa bowl vegetables", "grilled chicken salad", "sprouts salad healthy", "buddha bowl fresh"],
    "Desserts": ["kheer Indian dessert", "jalebi sweet Indian", "kulfi ice cream Indian", "gulab jamun bowl"],
    "Seafood": ["grilled fish masala Indian", "prawn masala curry", "fish curry rice Kerala", "crab curry seafood"],
}


def slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")


def strip_html(value: str) -> str:
    return re.sub(r"<[^>]+>", "", value or "").strip()


def commons_search(query: str, limit: int = 12) -> list[dict[str, Any]]:
    params = urllib.parse.urlencode({
        "action": "query",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrlimit": str(limit),
        "gsrsearch": f"{query} filetype:bitmap",
        "prop": "imageinfo",
        "iiprop": "url|extmetadata|mime|size",
        "iiurlwidth": "640",
        "format": "json",
    })
    url = f"https://commons.wikimedia.org/w/api.php?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        print(f"  WARN search failed for '{query}': {exc}")
        return []

    pages = sorted(
        data.get("query", {}).get("pages", {}).values(),
        key=lambda p: p.get("index", 999),
    )
    candidates: list[dict[str, Any]] = []
    for p in pages:
        title = str(p.get("title", ""))
        title_low = title.lower()
        if any(tok in title_low for tok in BANNED_TITLE_TOKENS):
            continue
        infos = p.get("imageinfo") or []
        if not infos:
            continue
        ii = infos[0]
        mime = ii.get("mime", "")
        if mime not in ("image/jpeg", "image/png", "image/webp"):
            continue
        w = int(ii.get("width", 0))
        h = int(ii.get("height", 0))
        if w < 500 or h < 350:
            continue
        ratio = w / max(1, h)
        if not (0.72 <= ratio <= 1.95):
            continue
        meta = ii.get("extmetadata") or {}
        lic = strip_html(meta.get("LicenseShortName", {}).get("value", ""))
        if not lic or not any(tok in lic.lower() for tok in ALLOWED_LICENSES):
            continue
        thumb_url = ii.get("thumburl") or ii.get("url")
        if not thumb_url:
            continue
        artist = strip_html(meta.get("Artist", {}).get("value", ""))[:120] or "Wikimedia Commons contributor"
        desc_url = ii.get("descriptionurl", "")
        candidates.append({
            "title": title,
            "thumb_url": thumb_url,
            "source_url": desc_url,
            "mime": mime,
            "width": w,
            "height": h,
            "license": lic,
            "artist": artist,
        })
    return candidates


def download_image(url: str, dest: Path) -> bool:
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": USER_AGENT, "Accept": "image/*"},
            )
            with urllib.request.urlopen(req, timeout=25) as resp:
                raw = resp.read()
            if len(raw) < 4000:
                return False
            # Quick magic-byte check (JPEG/PNG/WEBP)
            is_jpeg = raw[:3] == b"\xff\xd8\xff"
            is_png = raw[:8] == b"\x89PNG\r\n\x1a\n"
            is_webp = raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"
            if not (is_jpeg or is_png or is_webp):
                return False
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw)
            return True
        except Exception as exc:
            if "429" in str(exc) and attempt < 2:
                time.sleep(2.5 * (attempt + 1))
                continue
            print(f"  WARN download failed ({attempt + 1}/3) {url[:70]}: {exc}")
            time.sleep(0.8)
    return False


def pick_and_download(
    queries: list[str],
    dest: Path,
    used_titles: set[str],
    limit: int = 12,
) -> dict[str, Any] | None:
    for q in queries:
        cands = commons_search(q, limit=limit)
        time.sleep(0.25)
        for cand in cands:
            if cand["title"] in used_titles:
                continue
            if download_image(cand["thumb_url"], dest):
                used_titles.add(cand["title"])
                return cand
    return None


def main() -> None:
    DISHES_DIR.mkdir(parents=True, exist_ok=True)
    RESTAURANTS_DIR.mkdir(parents=True, exist_ok=True)
    CATEGORIES_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)

    used_titles: set[str] = set()
    manifest: dict[str, Any] = {
        "source": "Wikimedia Commons (CC0 / CC BY / CC BY-SA / Public Domain)",
        "venue_verified": False,
        "note": (
            "Real licensed photographs representing each dish/cuisine. "
            "Dataset records are fictional and do not include restaurant-uploaded venue photos."
        ),
        "hero": None,
        "categories": {},
        "dishes": {},
        "restaurant_pools": {},
    }

    # 1. Hero real Indian food feast photo
    print("=== Fetching Hero photo ===")
    hero_dest = IMAGES_DIR / "hero-feast-real.jpg"
    hero_info = pick_and_download(
        ["Indian food thali spread", "Indian feast dishes table"],
        hero_dest,
        used_titles,
        limit=12,
    )
    if hero_info:
        manifest["hero"] = {"path": "/images/hero-feast-real.jpg", **hero_info}
        print(f"  OK hero -> {hero_info['title']} ({hero_info['license']})")

    # 2. All 46 unique base dish photos
    print(f"\n=== Fetching {len(DISH_SEARCH_QUERIES)} unique base dish photos ===")
    for dish_name, queries in sorted(DISH_SEARCH_QUERIES.items()):
        slug = slugify(dish_name)
        dest = DISHES_DIR / f"{slug}.jpg"
        info = pick_and_download(queries, dest, used_titles, limit=14)
        if info:
            manifest["dishes"][dish_name] = {"path": f"/images/dishes/{slug}.jpg", **info}
            print(f"  [OK] {dish_name} -> {info['title']} ({info['license']})")
        else:
            print(f"  [MISS] {dish_name}")

    # 3. 8 cuisine category photos
    print("\n=== Fetching 8 cuisine category photos ===")
    for cuisine, queries in CATEGORY_QUERIES.items():
        slug = slugify(cuisine)
        dest = CATEGORIES_DIR / f"{slug}.jpg"
        info = pick_and_download(queries, dest, used_titles, limit=14)
        if info:
            manifest["categories"][cuisine] = {"path": f"/images/categories/{slug}.jpg", **info}
            print(f"  [OK] category {cuisine} -> {info['title']} ({info['license']})")
        else:
            print(f"  [MISS] category {cuisine}")

    # 4. Unique restaurant pool (4 distinct real photos per cuisine = up to 32 unique restaurant covers!)
    print("\n=== Fetching restaurant cuisine photo pools (4 per cuisine) ===")
    for cuisine, queries in RESTAURANT_POOL_QUERIES.items():
        pool: list[dict[str, Any]] = []
        slug = slugify(cuisine)
        for idx, q in enumerate(queries, start=1):
            dest = RESTAURANTS_DIR / f"{slug}-{idx}.jpg"
            info = pick_and_download([q], dest, used_titles, limit=16)
            if info:
                pool.append({"path": f"/images/restaurants/{slug}-{idx}.jpg", **info})
                print(f"  [OK] {cuisine} #{idx} -> {info['title']} ({info['license']})")
        manifest["restaurant_pools"][cuisine] = pool

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    ATTR_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\n=== SUMMARY ===")
    print(f"  hero: {1 if manifest['hero'] else 0}")
    print(f"  dishes: {len(manifest['dishes'])}/{len(DISH_SEARCH_QUERIES)}")
    print(f"  categories: {len(manifest['categories'])}/{len(CATEGORY_QUERIES)}")
    total_pool = sum(len(v) for v in manifest["restaurant_pools"].values())
    print(f"  restaurant pool: {total_pool}")
    print(f"  unique Wikimedia files used: {len(used_titles)}")


if __name__ == "__main__":
    main()
