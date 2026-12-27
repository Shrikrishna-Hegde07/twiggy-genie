"""Budget and high-value (>₹2,000) confirmation guardrails."""

from __future__ import annotations

from dataclasses import dataclass

from app.core import GuardrailViolationError


@dataclass(frozen=True)
class BudgetCheckResult:
    total: int
    budget_limit: int | None
    high_value_threshold: int
    exceeds_budget: bool
    exceeds_high_value: bool
    requires_budget_override_approval: bool
    requires_high_value_approval: bool
    warnings: list[str]


def evaluate_budget(
    total: int,
    budget_limit: int | None,
    high_value_threshold: int = 2000,
) -> BudgetCheckResult:
    exceeds_budget = budget_limit is not None and total > budget_limit
    exceeds_high_value = total > high_value_threshold
    warnings: list[str] = []

    if exceeds_high_value:
        warnings.append(
            f"Order total ₹{total} exceeds the ₹{high_value_threshold:,} high-value threshold. "
            "Explicit additional user approval is required before placing this order."
        )
    if exceeds_budget and budget_limit is not None:
        warnings.append(
            f"Order total ₹{total} exceeds your budget of ₹{budget_limit} by ₹{total - budget_limit}. "
            "Explicit budget-override approval is required before placing this order."
        )

    return BudgetCheckResult(
        total=total,
        budget_limit=budget_limit,
        high_value_threshold=high_value_threshold,
        exceeds_budget=exceeds_budget,
        exceeds_high_value=exceeds_high_value,
        requires_budget_override_approval=exceeds_budget,
        requires_high_value_approval=exceeds_high_value,
        warnings=warnings,
    )


def enforce_budget_approvals(
    total: int,
    budget_limit: int | None,
    high_value_threshold: int,
    high_value_confirmed: bool,
    budget_override_confirmed: bool,
) -> BudgetCheckResult:
    check = evaluate_budget(total, budget_limit, high_value_threshold)
    if check.requires_high_value_approval and not high_value_confirmed:
        raise GuardrailViolationError(
            code="HIGH_VALUE_APPROVAL_REQUIRED",
            message=(
                f"Order total ₹{total} exceeds ₹{high_value_threshold:,}. "
                "Explicit additional confirmation (high_value_confirmed=true) is required."
            ),
            details={
                "total": total,
                "high_value_threshold": high_value_threshold,
                "requires_high_value_approval": True,
                "requires_budget_override_approval": check.requires_budget_override_approval,
                "budget_limit": budget_limit,
            },
        )
    if check.requires_budget_override_approval and not budget_override_confirmed:
        raise GuardrailViolationError(
            code="BUDGET_EXCEEDED_APPROVAL_REQUIRED",
            message=(
                f"Order total ₹{total} exceeds your budget of ₹{budget_limit}. "
                "Explicit budget-override confirmation (budget_override_confirmed=true) is required."
            ),
            details={
                "total": total,
                "budget_limit": budget_limit,
                "excess_inr": total - (budget_limit or 0),
                "requires_budget_override_approval": True,
                "requires_high_value_approval": check.requires_high_value_approval,
            },
        )
    return check
