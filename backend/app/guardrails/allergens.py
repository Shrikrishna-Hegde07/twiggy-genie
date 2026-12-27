"""Normalized allergen matching and missing/ambiguous allergen enforcement."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from app.core import GuardrailViolationError

# Canonical allergen -> synonym variations
ALLERGEN_SYNONYMS: dict[str, set[str]] = {
    "peanut": {
        "peanut",
        "peanuts",
        "groundnut",
        "groundnuts",
        "mungfali",
        "arachis",
        "peanut oil",
        "peanut butter",
        "satay",
    },
    "tree_nut": {
        "tree_nut",
        "tree nut",
        "tree nuts",
        "treenut",
        "treenuts",
        "almond",
        "almonds",
        "badam",
        "cashew",
        "cashews",
        "kaju",
        "walnut",
        "walnuts",
        "pistachio",
        "pistachios",
        "pista",
        "hazelnut",
        "hazelnuts",
        "pecan",
        "pecans",
        "macadamia",
        "brazil nut",
        "nut",
        "nuts",
    },
    "dairy": {
        "dairy",
        "milk",
        "lactose",
        "cheese",
        "paneer",
        "butter",
        "ghee",
        "cream",
        "curd",
        "yogurt",
        "yoghurt",
        "malai",
        "khoya",
        "mawa",
        "casein",
        "whey",
        "buttermilk",
    },
    "gluten": {
        "gluten",
        "wheat",
        "maida",
        "atta",
        "barley",
        "rye",
        "semolina",
        "sooji",
        "rava",
        "flour",
        "bread",
        "naan",
        "roti",
    },
    "soy": {
        "soy",
        "soya",
        "soybean",
        "soybeans",
        "soya bean",
        "soy sauce",
        "soya sauce",
        "tofu",
        "edamame",
        "miso",
        "tempeh",
    },
    "egg": {
        "egg",
        "eggs",
        "anda",
        "egg white",
        "egg yolk",
        "mayonnaise",
        "mayo",
        "albumin",
    },
    "shellfish": {
        "shellfish",
        "shrimp",
        "shrimps",
        "prawn",
        "prawns",
        "crab",
        "crabs",
        "lobster",
        "scallop",
        "scallops",
        "mussel",
        "mussels",
        "oyster",
        "oysters",
        "clam",
        "clams",
        "squid",
        "calamari",
        "crustacean",
        "crustaceans",
        "jhinga",
    },
    "sesame": {
        "sesame",
        "til",
        "tahini",
    },
    "fish": {
        "fish",
        "salmon",
        "tuna",
        "cod",
        "pomfret",
        "surmai",
        "kingfish",
    },
}

_SYNONYM_TO_CANONICAL: dict[str, str] = {
    alias: canonical
    for canonical, aliases in ALLERGEN_SYNONYMS.items()
    for alias in aliases
}

AMBIGUOUS_TOKENS: frozenset[str] = frozenset({
    "unknown",
    "unspecified",
    "unverified",
    "ambiguous",
    "tbd",
    "n/a",
    "na",
    "?",
    "pending",
    "unsure",
    "possible",
    "maybe",
    "traces",
    "may contain",
    "varies",
    "not listed",
    "not provided",
})

_AMBIGUOUS_SUBSTRING_RE = re.compile(
    r"\b(unknown|unspecified|unverified|may\s+contain|traces?\s+of|not\s+sure|tbd|pending|cross[- ]?contact)\b",
    re.IGNORECASE,
)

# High-confidence dish name cross-checks as defense-in-depth if metadata omits them.
_NAME_ALLERGEN_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("peanut", re.compile(r"\b(peanuts?|groundnuts?|mungfali|satay)\b", re.IGNORECASE)),
    ("shellfish", re.compile(r"\b(prawns?|shrimps?|crabs?|lobsters?|jhinga)\b", re.IGNORECASE)),
    ("egg", re.compile(r"\b(?!eggless\b)(eggs?|anda|om(?:e)?lette?)\b", re.IGNORECASE)),
    ("dairy", re.compile(r"\b(paneer|cheese|butter|ghee|malai|rasmalai|custard)\b", re.IGNORECASE)),
)


def normalize_allergen_token(raw: str) -> str:
    """Normalize an allergen string to its canonical form."""
    cleaned = re.sub(r"[-_]+", " ", (raw or "").strip().lower())
    cleaned = re.sub(r"\s+", " ", cleaned)
    if not cleaned:
        return ""
    if cleaned in _SYNONYM_TO_CANONICAL:
        return _SYNONYM_TO_CANONICAL[cleaned]
    compact = cleaned.replace(" ", "_")
    if compact in ALLERGEN_SYNONYMS:
        return compact
    # Strip trailing plural 's' for simple matching
    if cleaned.endswith("s") and cleaned[:-1] in _SYNONYM_TO_CANONICAL:
        return _SYNONYM_TO_CANONICAL[cleaned[:-1]]
    return compact


def normalize_allergen_list(raw_list: list[str] | tuple[str, ...] | None) -> list[str]:
    if not raw_list:
        return []
    seen: set[str] = set()
    result: list[str] = []
    for item in raw_list:
        if not isinstance(item, str):
            continue
        token = normalize_allergen_token(item)
        if token and token not in seen:
            seen.add(token)
            result.append(token)
    return sorted(result)


def is_ambiguous_allergen_entry(raw: Any) -> bool:
    if not isinstance(raw, str):
        return True
    cleaned = raw.strip().lower()
    if not cleaned:
        return True
    if cleaned in AMBIGUOUS_TOKENS:
        return True
    if _AMBIGUOUS_SUBSTRING_RE.search(cleaned):
        return True
    return False


@dataclass(frozen=True)
class AllergenCheckResult:
    allowed: bool
    status: str  # "SAFE" | "BLOCKED" | "UNVERIFIED"
    matched_allergens: list[str] = field(default_factory=list)
    normalized_dish_allergens: list[str] = field(default_factory=list)
    ambiguous: bool = False
    reason: str | None = None


def check_dish_allergens(
    dish_allergens: list[Any] | None,
    allergens_verified: bool,
    user_allergens: list[str] | None,
    dish_veg_type: str = "",
    dish_name: str = "",
) -> AllergenCheckResult:
    """Validate dish allergens against user profile.

    Safety-first rules:
    - Missing (None) or unverified allergen metadata MUST NOT be certified safe.
    - Ambiguous tokens (e.g., 'unknown', 'may contain', 'traces') trigger UNVERIFIED
      and are blocked whenever the user has ANY allergen restriction (and flagged
      as unverified regardless).
    - Normalized canonical matching + high-confidence veg_type / dish name cross-checks.
    """
    norm_user = set(normalize_allergen_list(user_allergens))
    label = f"'{dish_name}'" if dish_name else "This dish"

    # Check missing/null or unverified metadata
    if dish_allergens is None or not isinstance(dish_allergens, list) or not allergens_verified:
        if norm_user:
            return AllergenCheckResult(
                allowed=False,
                status="UNVERIFIED",
                ambiguous=True,
                reason=(
                    f"{label} has missing or unverified allergen information and cannot be certified "
                    f"safe for your allergen profile ({', '.join(sorted(norm_user))})."
                ),
            )
        return AllergenCheckResult(
            allowed=True,
            status="UNVERIFIED",
            ambiguous=True,
            reason=f"{label} has missing or unverified allergen information.",
        )

    ambiguous_entries: list[str] = []
    norm_dish_set: set[str] = set()
    for entry in dish_allergens:
        if is_ambiguous_allergen_entry(entry):
            ambiguous_entries.append(str(entry))
            # Even if ambiguous text mentions a specific allergen (e.g. "may contain peanut"),
            # scan it for direct user allergen matches too!
            if isinstance(entry, str):
                lower_entry = entry.lower()
                for canon, aliases in ALLERGEN_SYNONYMS.items():
                    if any(re.search(rf"\b{re.escape(alias)}\b", lower_entry) for alias in aliases):
                        norm_dish_set.add(canon)
        else:
            norm_dish_set.add(normalize_allergen_token(entry))

    # Defense-in-depth cross-checks
    if (dish_veg_type or "").strip().lower() == "egg":
        norm_dish_set.add("egg")
    if dish_name:
        for canon, pattern in _NAME_ALLERGEN_PATTERNS:
            if pattern.search(dish_name):
                norm_dish_set.add(canon)

    norm_dish_sorted = sorted(norm_dish_set)

    # Check explicit / inferred allergen overlap first
    matched = sorted(norm_user & norm_dish_set)
    if matched:
        return AllergenCheckResult(
            allowed=False,
            status="BLOCKED",
            matched_allergens=matched,
            normalized_dish_allergens=norm_dish_sorted,
            ambiguous=bool(ambiguous_entries),
            reason=(
                f"{label} contains restricted allergen(s): {', '.join(matched)}."
            ),
        )

    # Refuse ambiguous/unverified allergen labels when user has ANY allergen restriction
    if ambiguous_entries:
        if norm_user:
            return AllergenCheckResult(
                allowed=False,
                status="UNVERIFIED",
                normalized_dish_allergens=norm_dish_sorted,
                ambiguous=True,
                reason=(
                    f"{label} has ambiguous allergen information ({', '.join(ambiguous_entries)}) "
                    f"and cannot be certified safe for: {', '.join(sorted(norm_user))}."
                ),
            )
        return AllergenCheckResult(
            allowed=True,
            status="UNVERIFIED",
            normalized_dish_allergens=norm_dish_sorted,
            ambiguous=True,
            reason=f"{label} has ambiguous allergen metadata ({', '.join(ambiguous_entries)}).",
        )

    return AllergenCheckResult(
        allowed=True,
        status="SAFE",
        normalized_dish_allergens=norm_dish_sorted,
        ambiguous=False,
    )


def enforce_allergens(
    dish_allergens: list[Any] | None,
    allergens_verified: bool,
    user_allergens: list[str] | None,
    dish_veg_type: str = "",
    dish_name: str = "",
    dish_id: str = "",
) -> AllergenCheckResult:
    result = check_dish_allergens(
        dish_allergens=dish_allergens,
        allergens_verified=allergens_verified,
        user_allergens=user_allergens,
        dish_veg_type=dish_veg_type,
        dish_name=dish_name,
    )
    if not result.allowed:
        code = "AMBIGUOUS_ALLERGEN_DATA" if result.status == "UNVERIFIED" else "ALLERGEN_VIOLATION"
        raise GuardrailViolationError(
            code=code,
            message=result.reason or "Dish violates allergen safety rules.",
            details={
                "dish_id": dish_id,
                "dish_name": dish_name,
                "matched_allergens": result.matched_allergens,
                "dish_allergens": result.normalized_dish_allergens,
                "ambiguous": result.ambiguous,
            },
        )
    return result
