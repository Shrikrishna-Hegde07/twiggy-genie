"""Second-pass precision fetcher ensuring EVERY image strictly matches its dish/cuisine.

1. Removes any weak/false-positive matches from pass 1 (e.g. Salar de Atacama.jpg).
2. Enforces mandatory keyword match in the Wikimedia Commons filename.
3. Fetches missing dishes, hero image, 8 cuisine categories, and distinct restaurant pools.
4. Updates both data/media/image_manifest.json and frontend/public/images/ATTRIBUTION.json.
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

USER_AGENT = "TwiggyGenieFoodApp/1.0 (https://github.com/Shrikrishna-Hegde07/twiggy-genie; hackathon-project)"

ALLOWED_LICENSES = ("cc0", "cc by", "cc-by", "public domain", "pd")
BANNED_TITLE_TOKENS = (
    "logo", "icon", "map", "diagram", "chart", "menu", "sign", "poster",
    "packaging", "packet", "wrapper", "box", "flag", "painting", "drawing",
    "illustration", "stamp", "coin", "newspaper", "book", "advertisement",
    "collage", "svg", "vendor", "seller", "shop", "market", "atacama", "chile",
    "street vendor", "raw ", "uncooked", "harvest", "farm", "field", "plant",
    "making ", "preparing ", "recipe book", "cart", "stall",
)

# Remove false positives from pass 1 explicitly
BAD_DISH_OVERRIDES = {
    "Chilli Paneer",
    "Quinoa Salad",
    "Pav Bhaji",
    "Egg Fried Rice",
    "Grilled Chicken Bowl",
    "Paneer Biryani",
}
BAD_POOL_TITLES = {
    "File:Bhairunath Kulfi Ice-cream vendor.jpg",
    "File:Mutton Momos.jpg",
}

# (dish_name -> (required_any_tokens_in_title, [search_queries]))
DISH_SPECS: dict[str, tuple[tuple[str, ...], list[str]]] = {
    "Aloo Paratha": (("paratha",), ["intitle:aloo intitle:paratha", "intitle:paratha"]),
    "Butter Chicken": (("butter", "makhani", "murgh"), ["intitle:butter intitle:chicken", "intitle:murgh intitle:makhani"]),
    "Chettinad Chicken": (("chettinad",), ["intitle:chettinad intitle:chicken", "intitle:chettinad"]),
    "Chicken Kathi Roll": (("roll", "kati", "kathi"), ["intitle:kathi intitle:roll", "intitle:kati intitle:roll", "intitle:chicken intitle:roll"]),
    "Chilli Paneer": (("paneer",), ["intitle:chilli intitle:paneer", "intitle:chili intitle:paneer"]),
    "Chocolate Brownie": (("brownie",), ["intitle:chocolate intitle:brownie", "intitle:brownie"]),
    "Crab Masala": (("crab",), ["intitle:crab intitle:curry", "intitle:crab intitle:masala", "intitle:crab Indian"]),
    "Dabeli": (("dabeli",), ["intitle:dabeli"]),
    "Dal Makhani": (("makhani", "dal"), ["intitle:dal intitle:makhani", "intitle:daal intitle:makhani"]),
    "Egg Biryani": (("biryani", "biriyani"), ["intitle:egg intitle:biryani", "intitle:egg intitle:biriyani"]),
    "Egg Fried Rice": (("fried", "rice"), ["intitle:egg intitle:fried intitle:rice", "intitle:fried intitle:rice"]),
    "Fruit Custard": (("custard",), ["intitle:fruit intitle:custard", "intitle:custard fruit"]),
    "Grilled Chicken Bowl": (("chicken", "salad"), ["intitle:grilled intitle:chicken intitle:salad", "intitle:chicken intitle:bowl"]),
    "Gulab Jamun": (("gulab", "jamun"), ["intitle:gulab intitle:jamun"]),
    "Idli Sambar": (("idli",), ["intitle:idli intitle:sambar", "intitle:idli intitle:sambhar", "intitle:idli"]),
    "Kadai Paneer": (("paneer",), ["intitle:kadai intitle:paneer", "intitle:karahi intitle:paneer", "intitle:kadhai intitle:paneer"]),
    "Millet Khichdi": (("khichdi", "khichri", "pongal"), ["intitle:khichdi", "intitle:khichri"]),
    "Paneer Biryani": (("paneer", "biryani"), ["intitle:paneer intitle:biryani", "intitle:veg intitle:biryani"]),
    "Pav Bhaji": (("bhaji",), ["intitle:pav intitle:bhaji"]),
    "Quinoa Salad": (("quinoa",), ["intitle:quinoa intitle:salad", "intitle:quinoa bowl"]),
    "Rasmalai": (("rasmalai", "malai"), ["intitle:rasmalai", "intitle:ras intitle:malai"]),
    "Rogan Josh": (("rogan", "josh"), ["intitle:rogan intitle:josh"]),
    "Veg Dum Biryani": (("biryani", "biriyani"), ["intitle:vegetable intitle:biryani", "intitle:veg intitle:biryani"]),
    "Veg Hakka Noodles": (("noodle", "chow"), ["intitle:hakka intitle:noodles", "intitle:veg intitle:noodles"]),
    "Veg Manchurian": (("manchurian",), ["intitle:manchurian"]),
    "Veg Thali": (("thali",), ["intitle:veg intitle:thali", "intitle:vegetarian intitle:thali", "intitle:indian intitle:thali"]),
}

HERO_SPEC = (("thali", "feast", "indian", "dinner", "meal", "biryani"), ["intitle:indian intitle:thali", "intitle:south intitle:indian intitle:thali"])

CATEGORY_SPECS: dict[str, tuple[tuple[str, ...], list[str]]] = {
    "Biryani": (("biryani", "biriyani"), ["intitle:dum intitle:biryani", "intitle:chicken intitle:biryani"]),
    "South Indian": (("dosa", "idli", "sadhya", "sambar"), ["intitle:masala intitle:dosa", "intitle:sadya"]),
    "North Indian": (("naan", "paneer", "curry", "paratha", "roti"), ["intitle:naan intitle:paneer", "intitle:north intitle:indian intitle:thali"]),
    "Chinese": (("noodle", "fried rice", "manchurian", "momos", "chow"), ["intitle:chow intitle:mein", "intitle:hakka"]),
    "Street Food": (("chaat", "samosa", "puri", "bhaji"), ["intitle:samosa", "intitle:chaat"]),
    "Healthy": (("salad", "sprout", "quinoa", "bowl"), ["intitle:quinoa", "intitle:green intitle:salad"]),
    "Desserts": (("mithai", "gulab", "sweet", "jalebi", "kheer", "barfi"), ["intitle:indian intitle:sweets", "intitle:mithai", "intitle:kheer"]),
    "Seafood": (("prawn", "fish", "crab", "shrimp", "seafood"), ["intitle:fish intitle:curry", "intitle:prawn intitle:curry"]),
}

POOL_SPECS: dict[str, list[tuple[tuple[str, ...], str]]] = {
    "Biryani": [
        (("biryani", "biriyani"), "intitle:biryani rice"),
        (("biryani", "biriyani"), "intitle:hyderabadi biryani"),
    ],
    "South Indian": [
        (("dosa",), "intitle:dosa chutney"),
        (("pongal", "idli", "vada"), "intitle:pongal Indian"),
    ],
    "North Indian": [
        (("tandoori", "tikka"), "intitle:tandoori chicken"),
        (("dal", "tadka"), "intitle:dal tadka"),
    ],
    "Chinese": [
        (("noodle", "mein"), "intitle:noodles bowl"),
        (("fried", "rice"), "intitle:fried rice vegetable"),
        (("momos", "momo", "dumpling"), "intitle:veg momos"),
        (("manchurian", "gobi"), "intitle:gobi manchurian"),
    ],
    "Street Food": [
        (("samosa",), "intitle:samosa chutney"),
        (("tikki", "chaat"), "intitle:aloo tikki"),
        (("puri", "chaat"), "intitle:sev puri"),
    ],
    "Healthy": [
        (("salad",), "intitle:fresh salad bowl"),
        (("khichdi", "oats", "bowl"), "intitle:vegetable salad"),
    ],
    "Desserts": [
        (("kheer", "payasam"), "intitle:kheer"),
        (("barfi", "burfi", "ladoo", "laddu"), "intitle:ladoo"),
    ],
    "Seafood": [
        (("fish", "fry"), "intitle:fried fish Indian"),
        (("crab",), "intitle:crab masala"),
        (("prawn", "shrimp"), "intitle:prawn fry"),
    ],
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
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=25) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            break
        except Exception as exc:
            if "429" in str(exc) and attempt < 2:
                time.sleep(3.0 * (attempt + 1))
                continue
            print(f"  WARN search '{query}': {exc}")
            return []
    else:
        return []

    pages = sorted(data.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 999))
    results = []
    for p in pages:
        title = str(p.get("title", ""))
        tlow = title.lower()
        if any(b in tlow for b in BANNED_TITLE_TOKENS):
            continue
        infos = p.get("imageinfo") or []
        if not infos:
            continue
        ii = infos[0]
        mime = ii.get("mime", "")
        if mime not in ("image/jpeg", "image/png", "image/webp"):
            continue
        w, h = int(ii.get("width", 0)), int(ii.get("height", 0))
        if w < 500 or h < 350 or not (0.72 <= w / max(1, h) <= 1.95):
            continue
        meta = ii.get("extmetadata") or {}
        lic = strip_html(meta.get("LicenseShortName", {}).get("value", ""))
        if not lic or not any(tok in lic.lower() for tok in ALLOWED_LICENSES):
            continue
        thumb = ii.get("thumburl") or ii.get("url")
        if not thumb:
            continue
        results.append({
            "title": title,
            "thumb_url": thumb,
            "source_url": ii.get("descriptionurl", ""),
            "mime": mime,
            "width": w,
            "height": h,
            "license": lic,
            "artist": strip_html(meta.get("Artist", {}).get("value", ""))[:120] or "Wikimedia Commons contributor",
        })
    return results


def download(url: str, dest: Path) -> bool:
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "image/*"})
            with urllib.request.urlopen(req, timeout=25) as resp:
                raw = resp.read()
            if len(raw) < 4000:
                return False
            if not (raw[:3] == b"\xff\xd8\xff" or raw[:8] == b"\x89PNG\r\n\x1a\n" or (raw[:4] == b"RIFF" and raw[8:12] == b"WEBP")):
                return False
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw)
            return True
        except Exception as exc:
            if "429" in str(exc) and attempt < 2:
                time.sleep(3.5 * (attempt + 1))
                continue
            print(f"  WARN download ({attempt + 1}/3) {url[:65]}: {exc}")
            time.sleep(1.0)
    return False


def pick_strict(
    required_any: tuple[str, ...],
    queries: list[str],
    dest: Path,
    used_titles: set[str],
) -> dict[str, Any] | None:
    for q in queries:
        cands = commons_search(q, limit=15)
        time.sleep(0.55)
        for c in cands:
            if c["title"] in used_titles:
                continue
            tlow = c["title"].lower()
            if not any(tok in tlow for tok in required_any):
                continue
            if download(c["thumb_url"], dest):
                used_titles.add(c["title"])
                time.sleep(0.5)
                return c
    return None


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    # Remove bad overrides from pass 1
    for name in BAD_DISH_OVERRIDES:
        if name in manifest.get("dishes", {}):
            p = REPO_ROOT / "frontend" / "public" / manifest["dishes"][name]["path"].lstrip("/")
            if p.exists():
                p.unlink()
            del manifest["dishes"][name]

    for cuisine, items in list(manifest.get("restaurant_pools", {}).items()):
        kept = []
        for entry in items:
            if entry.get("title") in BAD_POOL_TITLES:
                p = REPO_ROOT / "frontend" / "public" / entry["path"].lstrip("/")
                if p.exists():
                    p.unlink()
                continue
            kept.append(entry)
        manifest["restaurant_pools"][cuisine] = kept

    used_titles: set[str] = set()
    if manifest.get("hero"):
        used_titles.add(manifest["hero"]["title"])
    for d in manifest.get("dishes", {}).values():
        used_titles.add(d["title"])
    for c in manifest.get("categories", {}).values():
        used_titles.add(c["title"])
    for pool in manifest.get("restaurant_pools", {}).values():
        for e in pool:
            used_titles.add(e["title"])

    # 1. Hero
    if not manifest.get("hero"):
        print("=== Hero ===")
        info = pick_strict(HERO_SPEC[0], HERO_SPEC[1], IMAGES_DIR / "hero-feast-real.jpg", used_titles)
        if info:
            manifest["hero"] = {"path": "/images/hero-feast-real.jpg", **info}
            print(f"  [OK] hero -> {info['title']} ({info['license']})")

    # 2. Missing / overridden dishes
    print("\n=== Dishes (strict keyword match) ===")
    for name, (req, qs) in sorted(DISH_SPECS.items()):
        if name in manifest["dishes"]:
            continue
        slug = slugify(name)
        info = pick_strict(req, qs, DISHES_DIR / f"{slug}.jpg", used_titles)
        if info:
            manifest["dishes"][name] = {"path": f"/images/dishes/{slug}.jpg", **info}
            print(f"  [OK] {name} -> {info['title']} ({info['license']})")
        else:
            print(f"  [MISS] {name}")

    # 3. Categories
    print("\n=== Categories ===")
    for cuisine, (req, qs) in CATEGORY_SPECS.items():
        if cuisine in manifest["categories"]:
            continue
        slug = slugify(cuisine)
        info = pick_strict(req, qs, CATEGORIES_DIR / f"{slug}.jpg", used_titles)
        if info:
            manifest["categories"][cuisine] = {"path": f"/images/categories/{slug}.jpg", **info}
            print(f"  [OK] category {cuisine} -> {info['title']} ({info['license']})")
        else:
            print(f"  [MISS] category {cuisine}")

    # 4. Expand restaurant pools
    print("\n=== Restaurant Pools ===")
    for cuisine, specs in POOL_SPECS.items():
        pool = manifest["restaurant_pools"].setdefault(cuisine, [])
        slug = slugify(cuisine)
        for req, q in specs:
            if len(pool) >= 4:
                break
            idx = len(pool) + 1
            dest = RESTAURANTS_DIR / f"{slug}-p{idx}.jpg"
            info = pick_strict(req, [q], dest, used_titles)
            if info:
                pool.append({"path": f"/images/restaurants/{slug}-p{idx}.jpg", **info})
                print(f"  [OK] {cuisine} pool -> {info['title']} ({info['license']})")

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    ATTR_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    print("\n=== FINAL PHOTO AUDIT ===")
    print(f"  hero: {1 if manifest.get('hero') else 0}")
    print(f"  dishes: {len(manifest['dishes'])}/46")
    print(f"  categories: {len(manifest['categories'])}/8")
    print("  pools:", {k: len(v) for k, v in manifest["restaurant_pools"].items()})
    print(f"  unique Wikimedia files: {len(used_titles)}")


if __name__ == "__main__":
    main()
