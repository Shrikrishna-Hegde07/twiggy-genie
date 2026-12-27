"""Dietary restriction guardrail (independent backend enforcement)."""

from __future__ import annotations

from dataclasses import dataclass

from app.config import DIET_ALIASES, SUPPORTED_DIETS
from app.core import GuardrailViolationError


def normalize_diet(value: str) -> str:
    """Normalize diet label to one of veg, jain, eggetarian, nonveg."""
    cleaned = (value or "").strip().lower()
    if cleaned in DIET_ALIASES:
        return DIET_ALIASES[cleaned]
    raise GuardrailViolationError(
        code="INVALID_DIET",
        message=f"Unsupported diet '{value}'. Supported values: {', '.join(SUPPORTED_DIETS)}.",
        details={"supported_diets": list(SUPPORTED_DIETS)},
    )


@dataclass(frozen=True)
class DietCheckResult:
    allowed: bool
    user_diet: str
    dish_veg_type: str
    jain_friendly: bool
    reason: str | None = None


def check_diet_compatibility(
    user_diet: str,
    dish_veg_type: str,
    jain_friendly: bool,
    dish_name: str = "",
) -> DietCheckResult:
    """Enforce strict dietary compatibility rules."""
    diet = normalize_diet(user_diet)
    veg_type = (dish_veg_type or "").strip().lower()
    label = f"'{dish_name}'" if dish_name else "This dish"

    if diet == "veg":
        if veg_type != "veg":
            return DietCheckResult(
                allowed=False,
                user_diet=diet,
                dish_veg_type=veg_type,
                jain_friendly=bool(jain_friendly),
                reason=f"{label} is '{veg_type}', which is not permitted for a vegetarian (veg) profile.",
            )
    elif diet == "jain":
        if veg_type != "veg" or not bool(jain_friendly):
            return DietCheckResult(
                allowed=False,
                user_diet=diet,
                dish_veg_type=veg_type,
                jain_friendly=bool(jain_friendly),
                reason=f"{label} is not explicitly marked Jain-friendly (veg_type='{veg_type}', jain_friendly={bool(jain_friendly)}).",
            )
    elif diet == "eggetarian":
        if veg_type not in ("veg", "egg"):
            return DietCheckResult(
                allowed=False,
                user_diet=diet,
                dish_veg_type=veg_type,
                jain_friendly=bool(jain_friendly),
                reason=f"{label} is '{veg_type}', which is not permitted for an eggetarian profile.",
            )
    elif diet == "nonveg":
        if veg_type not in ("veg", "egg", "nonveg"):
            return DietCheckResult(
                allowed=False,
                user_diet=diet,
                dish_veg_type=veg_type,
                jain_friendly=bool(jain_friendly),
                reason=f"{label} has an unknown dietary classification '{veg_type}' and cannot be certified safe.",
            )

    return DietCheckResult(
        allowed=True,
        user_diet=diet,
        dish_veg_type=veg_type,
        jain_friendly=bool(jain_friendly),
    )


def enforce_diet(
    user_diet: str,
    dish_veg_type: str,
    jain_friendly: bool,
    dish_name: str = "",
    dish_id: str = "",
) -> None:
    result = check_diet_compatibility(user_diet, dish_veg_type, jain_friendly, dish_name)
    if not result.allowed:
        raise GuardrailViolationError(
            code="DIET_VIOLATION",
            message=result.reason or "Dish violates user dietary restriction.",
            details={
                "dish_id": dish_id,
                "dish_name": dish_name,
                "user_diet": result.user_diet,
                "dish_veg_type": result.dish_veg_type,
                "jain_friendly": result.jain_friendly,
            },
        )
