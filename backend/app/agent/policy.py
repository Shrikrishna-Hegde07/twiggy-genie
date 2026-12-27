"""Explicit Ask-vs-Act intent policy and natural-language constraint extraction."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Literal

ActionDecision = Literal["ACT", "ASK", "WAIT_CONFIRM", "REFUSE_UNSAFE"]

IntentKind = Literal[
    "SEARCH",
    "SELECT",
    "MODIFY_QUANTITY",
    "SWAP_ITEM",
    "VIEW_CART",
    "PREVIEW_ORDER",
    "CONFIRM_ORDER",
    "APPROVE_EXTRA",
    "DECLINE_ORDER",
    "TRACK_ORDER",
    "CANCEL_ORDER",
    "SUPPORT_HELP",
    "CLARIFY",
]

NUMBER_WORDS: dict[str, int] = {
    "one": 1,
    "a": 1,
    "an": 1,
    "two": 2,
    "couple": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
}

CUISINE_KEYWORDS: dict[str, str] = {
    "south indian": "South Indian",
    "dosa": "South Indian",
    "idli": "South Indian",
    "vada": "South Indian",
    "upma": "South Indian",
    "lemon rice": "South Indian",
    "north indian": "North Indian",
    "paratha": "North Indian",
    "chole": "North Indian",
    "dal makhani": "North Indian",
    "butter chicken": "North Indian",
    "kadai paneer": "North Indian",
    "rogan josh": "North Indian",
    "jeera rice": "North Indian",
    "chinese": "Chinese",
    "hakka": "Chinese",
    "noodles": "Chinese",
    "manchurian": "Chinese",
    "fried rice": "Chinese",
    "schezwan": "Chinese",
    "kung pao": "Chinese",
    "chilli paneer": "Chinese",
    "biryani": "Biryani",
    "seafood": "Seafood",
    "prawn": "Seafood",
    "crab": "Seafood",
    "fish": "Seafood",
    "dessert": "Desserts",
    "sweet": "Desserts",
    "gulab jamun": "Desserts",
    "brownie": "Desserts",
    "custard": "Desserts",
    "rasmalai": "Desserts",
    "chikki": "Desserts",
    "street food": "Street Food",
    "chaat": "Street Food",
    "pani puri": "Street Food",
    "bhel": "Street Food",
    "pav bhaji": "Street Food",
    "vada pav": "Street Food",
    "dabeli": "Street Food",
    "kathi roll": "Street Food",
    "healthy": "Healthy",
    "salad": "Healthy",
    "quinoa": "Healthy",
    "khichdi": "Healthy",
    "sprouts": "Healthy",
}

ALLERGEN_MENTION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("peanut", re.compile(r"\b(?:no|without|allergic to|avoid|free from)\s+peanuts?\b|\bpeanut[- ]free\b", re.IGNORECASE)),
    ("dairy", re.compile(r"\b(?:no|without|allergic to|avoid|free from)\s+(?:dairy|milk|lactose)\b|\bdairy[- ]free\b", re.IGNORECASE)),
    ("gluten", re.compile(r"\b(?:no|without|allergic to|avoid|free from)\s+gluten\b|\bgluten[- ]free\b", re.IGNORECASE)),
    ("soy", re.compile(r"\b(?:no|without|allergic to|avoid|free from)\s+soya?\b|\bsoya?[- ]free\b", re.IGNORECASE)),
    ("egg", re.compile(r"\b(?:no|without|allergic to|avoid|free from)\s+eggs?\b|\begg[- ]free\b", re.IGNORECASE)),
    ("tree_nut", re.compile(r"\b(?:no|without|allergic to|avoid|free from)\s+(?:tree[ _]?nuts?|nuts?)\b|\bnut[- ]free\b", re.IGNORECASE)),
    ("shellfish", re.compile(r"\b(?:no|without|allergic to|avoid|free from)\s+(?:shellfish|prawns?|shrimps?|crab)\b|\bshellfish[- ]free\b", re.IGNORECASE)),
)


@dataclass
class ExtractedConstraints:
    raw_text: str
    intent: IntentKind
    decision: ActionDecision
    decision_reason: str
    dish_query: str | None = None
    restaurant_query: str | None = None
    restaurant_id: str | None = None
    cuisine: str | None = None
    quantity: int | None = None
    max_budget: int | None = None
    max_eta_minutes: int | None = None
    min_spice: int | None = None
    max_spice: int | None = None
    jain_only: bool = False
    veg_only: bool = False
    mentioned_allergens: list[str] = field(default_factory=list)
    order_id: str | None = None
    less_spicy_swap: bool = False
    swap_target: str | None = None
    clarifying_question: str | None = None


def _parse_quantity(text: str) -> int | None:
    low = text.lower()
    # Check "for two" / "for 3"
    m = re.search(r"\bfor\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b", low)
    if m:
        tok = m.group(1)
        return int(tok) if tok.isdigit() else NUMBER_WORDS.get(tok)
    # Check "make it two" / "x2" / "order 10 ..."
    m = re.search(r"\b(?:make it|order|get me|want|give me|add|qty|quantity)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b", low)
    if m:
        tok = m.group(1)
        return int(tok) if tok.isdigit() else NUMBER_WORDS.get(tok)
    m = re.search(r"\b(\d+)\s+(?:paneer|chicken|veg|egg|mutton|prawn|biryani|dosa|idli|plate|order|item)", low)
    if m:
        return int(m.group(1))
    m = re.search(r"\bx\s*(\d+)\b", low)
    if m:
        return int(m.group(1))
    return None


def _parse_budget(text: str) -> int | None:
    m = re.search(r"\b(?:under|below|less than|max|within|budget(?:\s+of)?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})\b", text, re.IGNORECASE)
    if m:
        return int(m.group(1))
    m = re.search(r"(?:₹|rs\.?)\s*(\d{2,6})\b", text, re.IGNORECASE)
    if m:
        return int(m.group(1))
    return None


def _parse_eta(text: str) -> int | None:
    m = re.search(r"\b(?:in|within|under|arrives?\s+in)\s*(\d{1,3})\s*(?:min|mins|minutes?)\b", text, re.IGNORECASE)
    if m:
        return int(m.group(1))
    return None


def _parse_cuisine(text: str) -> str | None:
    low = text.lower()
    for kw, cuisine in CUISINE_KEYWORDS.items():
        if re.search(rf"\b{re.escape(kw)}\b", low):
            return cuisine
    return None


def _parse_dish_query(text: str) -> str | None:
    low = text.lower()
    specific_dishes = (
        "paneer biryani",
        "hyderabadi chicken biryani",
        "chicken biryani",
        "mutton biryani",
        "egg biryani",
        "veg dum biryani",
        "egg fried rice",
        "schezwan fried rice",
        "fried rice",
        "veg hakka noodles",
        "hakka noodles",
        "veg manchurian",
        "kung pao chicken",
        "chilli paneer",
        "prawn curry",
        "crab masala",
        "fish fry",
        "veg thali",
        "mysore masala dosa",
        "masala dosa",
        "idli sambar",
        "medu vada",
        "rava upma",
        "lemon rice",
        "chettinad chicken",
        "butter chicken",
        "paneer butter masala",
        "kadai paneer",
        "dal makhani",
        "chole bhature",
        "aloo paratha",
        "jeera rice",
        "rogan josh",
        "gulab jamun",
        "chocolate brownie",
        "fruit custard",
        "peanut chikki",
        "rasmalai",
        "pani puri",
        "bhel puri",
        "pav bhaji",
        "vada pav",
        "chicken kathi roll",
        "dabeli",
        "millet khichdi",
        "quinoa salad",
        "paneer tikka salad",
        "sprouts chaat",
        "grilled chicken bowl",
        "biryani",
        "paneer",
        "chicken",
        "prawn",
        "crab",
        "fish",
        "dosa",
        "noodles",
        "rice",
        "salad",
        "chaat",
    )
    for phrase in specific_dishes:
        if phrase in low:
            return phrase
    return None


def _is_affirmative(text: str) -> bool:
    low = text.strip().lower().rstrip(".! ")
    if low in {
        "yes", "y", "yeah", "yep", "yup", "confirm", "confirmed", "approve", "approved",
        "go ahead", "place order", "place it", "place the order", "proceed", "yes please",
        "yes confirm", "confirm order", "ok place it", "sure place it", "i approve",
        "yes i approve", "yes proceed", "yes go ahead", "yes place the order",
        "i confirm", "yes i confirm", "approve and place",
    }:
        return True
    return bool(re.match(r"^(yes|confirm|approved?|go ahead|i approve|proceed)\b.*(?:order|₹|budget|high[- ]value|total|place)?", low))


def _is_negative(text: str) -> bool:
    low = text.strip().lower().rstrip(".! ")
    return low in {"no", "n", "nope", "cancel", "don't", "dont", "stop", "nevermind", "never mind", "no thanks", "skip"}


def analyze_user_message(message: str, state: dict[str, Any] | None = None) -> ExtractedConstraints:
    """Apply explicit Ask-vs-Act policy to a user message plus persisted conversation state."""
    st = state or {}
    text = (message or "").strip()
    low = text.lower()

    pending_conf_id = st.get("pending_confirmation_id")
    pending_extra_approval = bool(st.get("pending_high_value_approval") or st.get("pending_budget_override_approval"))
    last_dish_id = st.get("last_added_dish_id") or st.get("last_selected_dish_id")
    has_cart_item = bool(st.get("has_cart_item") or last_dish_id)

    order_id_match = re.search(r"\b(ORD-[A-Z0-9]{6,12})\b", text.upper())
    rest_id_match = re.search(r"\b(R\d{3})\b", text.upper())

    # 1. Explicit approval/confirmation handling when preview is pending
    if pending_conf_id and _is_negative(text):
        return ExtractedConstraints(
            raw_text=text,
            intent="DECLINE_ORDER",
            decision="ACT",
            decision_reason="User declined the pending order preview.",
        )

    if pending_conf_id and _is_affirmative(text):
        if pending_extra_approval:
            return ExtractedConstraints(
                raw_text=text,
                intent="APPROVE_EXTRA",
                decision="ACT",
                decision_reason="User gave explicit additional approval for budget/high-value order.",
            )
        return ExtractedConstraints(
            raw_text=text,
            intent="CONFIRM_ORDER",
            decision="ACT",
            decision_reason="User explicitly confirmed the pending preview_order confirmation_id.",
        )

    # 2. Order cancellation intent
    if re.search(r"\bcancel\b", low) and ("order" in low or order_id_match):
        return ExtractedConstraints(
            raw_text=text,
            intent="CANCEL_ORDER",
            decision="ACT" if (order_id_match or st.get("last_order_id")) else "ASK",
            decision_reason="User wants to cancel an existing order.",
            order_id=order_id_match.group(1) if order_id_match else st.get("last_order_id"),
            clarifying_question=None if (order_id_match or st.get("last_order_id")) else "Which order ID would you like me to cancel?",
        )

    # 3. Support / complaint / refund guidance (read-only assistance — NEVER auto-submits or approves refunds!)
    if re.search(
        r"\b(missing (?:an? |one )?item|wrong (?:dish|item|order|restaurant)|damaged|spilled|stale|cold food|poor quality|hasn'?t arrived|not delivered|never arrived|late delivery|delayed|refund|complaint|support ticket|help with (?:my )?order)\b",
        low,
    ):
        return ExtractedConstraints(
            raw_text=text,
            intent="SUPPORT_HELP",
            decision="ASK",
            decision_reason="Categorize support issue safely and ask user to confirm before submitting any ticket.",
            order_id=order_id_match.group(1) if order_id_match else st.get("last_order_id"),
        )

    # 4. Order tracking intent
    if re.search(r"\b(track|status|where is my order|my orders?|order history)\b", low) or (
        order_id_match and "cancel" not in low
    ):
        return ExtractedConstraints(
            raw_text=text,
            intent="TRACK_ORDER",
            decision="ACT",
            decision_reason="Tracking is a safe read-only MCP action.",
            order_id=order_id_match.group(1) if order_id_match else None,
        )

    # 4. View cart intent
    if re.search(r"\b(view cart|show cart|my cart|what'?s in my cart|check cart)\b", low):
        return ExtractedConstraints(
            raw_text=text,
            intent="VIEW_CART",
            decision="ACT",
            decision_reason="Viewing the cart is a safe read-only MCP action.",
        )

    # 5. Direct preview/checkout intent
    if re.search(r"\b(preview|checkout|place (?:the |my )?order|ready to order|confirm my cart)\b", low) and not pending_conf_id:
        return ExtractedConstraints(
            raw_text=text,
            intent="PREVIEW_ORDER",
            decision="ACT",
            decision_reason="Always run preview_order first and never skip explicit user confirmation.",
        )

    # 6. Quantity modification ("make it two", "double it", "set quantity to 3")
    qty_mod_match = re.search(r"\b(make it|change(?: quantity)? to|update(?: quantity)? to|double it|increase to)\b", low)
    if qty_mod_match and not _parse_dish_query(text):
        qty = 2 if "double" in low else _parse_quantity(text)
        if not has_cart_item:
            return ExtractedConstraints(
                raw_text=text,
                intent="CLARIFY",
                decision="ASK",
                decision_reason="User referenced a previous item ('it') with no active item in cart.",
                clarifying_question="Which dish would you like me to add two of? Tell me a dish name or cuisine and I'll find safe options for you.",
            )
        return ExtractedConstraints(
            raw_text=text,
            intent="MODIFY_QUANTITY",
            decision="ACT",
            decision_reason="Existing cart item is known and requested quantity is clear.",
            quantity=qty or 2,
        )

    # 7. Swap / substitution ("actually swap the paneer for something less spicy")
    if re.search(r"\b(swap|replace|instead|switch)\b", low):
        if not has_cart_item:
            return ExtractedConstraints(
                raw_text=text,
                intent="CLARIFY",
                decision="ASK",
                decision_reason="User asked to swap an item, but no cart item exists yet.",
                clarifying_question="Your cart is currently empty—what dish would you like to order first?",
            )
        less_spicy = bool(re.search(r"\b(less spicy|milder|mild|not spicy|low spice)\b", low))
        swap_target_match = re.search(r"\b(?:swap|replace|switch)\s+(?:the\s+)?([a-zA-Z ]+?)\s+(?:for|with)\b", low)
        return ExtractedConstraints(
            raw_text=text,
            intent="SWAP_ITEM",
            decision="ACT",
            decision_reason="User requested a dish substitution on an existing cart item.",
            swap_target=swap_target_match.group(1).strip() if swap_target_match else None,
            less_spicy_swap=less_spicy,
            dish_query=_parse_dish_query(low.split("for", 1)[-1]) if "for" in low else None,
            max_spice=2 if less_spicy else None,
        )

    # 8. Vague / ambiguous food requests ("something nice", "surprise me", "hungry", "food")
    vague_patterns = (
        r"^(?:something|anything)\s+(?:nice|good|tasty|yummy|delicious|food)$",
        r"^(?:i'?m\s+)?hungry$",
        r"^surprise\s+me$",
        r"^order\s+(?:me\s+)?food$",
        r"^get\s+(?:me\s+)?(?:something|food)$",
        r"^what\s+should\s+i\s+eat$",
        r"^recommend\s+(?:something|food)$",
    )
    cleaned_low = re.sub(r"[.!?]+$", "", low).strip()
    if any(re.match(p, cleaned_low) for p in vague_patterns):
        return ExtractedConstraints(
            raw_text=text,
            intent="CLARIFY",
            decision="ASK",
            decision_reason="Request lacks cuisine, dish, spice, or budget cues.",
            clarifying_question="What cuisine or dish are you in the mood for (for example South Indian, Biryani, Chinese, Healthy, or Desserts), and do you have a budget or spice preference?",
        )

    # 9. Extract structured ordering constraints for SEARCH/SELECT
    mentioned_allergens = [
        allergen for allergen, pat in ALLERGEN_MENTION_PATTERNS if pat.search(text)
    ]
    cuisine = _parse_cuisine(text)
    dish_query = _parse_dish_query(text)
    quantity = _parse_quantity(text)
    max_budget = _parse_budget(text)
    max_eta = _parse_eta(text)
    jain_only = bool(re.search(r"\bjain\b", low))
    veg_only = bool(re.search(r"\b(veg|vegetarian)\b", low)) and "nonveg" not in low and "non-veg" not in low

    min_spice: int | None = None
    max_spice: int | None = None
    if re.search(r"\b(very spicy|extra spicy|super spicy|fiery)\b", low):
        min_spice = 4
    elif re.search(r"\bspicy\b", low) and "not spicy" not in low and "less spicy" not in low:
        min_spice = 3
    elif re.search(r"\b(light|mild|less spicy|not spicy|gentle|bland)\b", low):
        max_spice = 2

    # Restaurant name extraction (e.g., "order from Spice House 7, whatever they recommend")
    restaurant_query: str | None = None
    m_rest = re.search(r"\bfrom\s+([A-Za-z0-9 &']+?)(?:,| whatever| please| for| under|$)", text, re.IGNORECASE)
    if m_rest:
        cand = m_rest.group(1).strip()
        if cand and cand.lower() not in {"here", "near me", "a restaurant"}:
            restaurant_query = cand

    return ExtractedConstraints(
        raw_text=text,
        intent="SEARCH",
        decision="ACT",
        decision_reason="Clear food search/order request with actionable constraints.",
        dish_query=dish_query,
        restaurant_query=restaurant_query,
        restaurant_id=rest_id_match.group(1) if rest_id_match else None,
        cuisine=cuisine,
        quantity=quantity or 1,
        max_budget=max_budget,
        max_eta_minutes=max_eta,
        min_spice=min_spice,
        max_spice=max_spice,
        jain_only=jain_only,
        veg_only=veg_only,
        mentioned_allergens=mentioned_allergens,
    )
