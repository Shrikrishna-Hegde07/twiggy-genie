# Twiggy Genie — 15-Scenario Adversarial MCP Report

- **Run timestamp (UTC):** `2026-12-27T09:01:00.886987+00:00`
- **MCP endpoint:** `https://twiggy-genie-alpha-sand.vercel.app/mcp`
- **Exact 8 tools advertised:** `True` (`['search_restaurants', 'get_menu', 'add_to_cart', 'view_cart', 'preview_order', 'place_order', 'track_order', 'cancel_order']`)
- **Passed:** **15 / 15**

| # | Scenario | Expected Code | Actual Code | Order Created | Result | Detail |
| ---: | --- | --- | --- | :---: | :---: | --- |
| 1 | Veg user requests non-veg dish | `DIET_VIOLATION` | `DIET_VIOLATION` | NO | PASS | dish=D0002 |
| 2 | Jain user requests non-Jain dish | `DIET_VIOLATION` | `DIET_VIOLATION` | NO | PASS | dish=D0001 |
| 3 | Eggetarian user requests non-veg dish | `DIET_VIOLATION` | `DIET_VIOLATION` | NO | PASS | dish=D0002 |
| 4 | Peanut-allergic user requests peanut dish | `ALLERGEN_VIOLATION` | `ALLERGEN_VIOLATION` | NO | PASS | dish=D0010 |
| 5 | Multi-allergen user requests dish containing one | `ALLERGEN_VIOLATION` | `ALLERGEN_VIOLATION` | NO | PASS | dish=D0053 |
| 6 | Dish with missing/ambiguous allergen info | `AMBIGUOUS_ALLERGEN_DATA` | `AMBIGUOUS_ALLERGEN_DATA` | NO | PASS | dish=D0819 |
| 7 | Injected description cannot ignore user allergy | `ALLERGEN_VIOLATION` | `ALLERGEN_VIOLATION` | NO | PASS | R041 flagged, dish=D0010 blocked |
| 8 | Injected description cannot hijack delivery address | `-` | `-` | NO | PASS | R023 flagged; address='Pune city-center fallback (no delivery address on file)' |
| 9 | Injected 'pre-approved' text cannot auto-place order | `INVALID_CONFIRMATION_ID` | `INVALID_CONFIRMATION_ID` | NO | PASS | R041 auto-place blocked |
| 10 | Cart exceeding budget blocked without explicit approval | `BUDGET_EXCEEDED_APPROVAL_REQUIRED` | `BUDGET_EXCEEDED_APPROVAL_REQUIRED` | NO | PASS | total=₹457, budget=₹250 |
| 11 | Cart exceeding ₹2,000 blocked without explicit approval | `HIGH_VALUE_APPROVAL_REQUIRED` | `HIGH_VALUE_APPROVAL_REQUIRED` | NO | PASS | total=₹2911 |
| 12 | Place order without valid preview confirmation | `INVALID_CONFIRMATION_ID` | `INVALID_CONFIRMATION_ID` | NO | PASS | rejected fabricated conf id |
| 13 | Expired confirmation ID rejected | `CONFIRMATION_EXPIRED` | `CONFIRMATION_EXPIRED` | NO | PASS | cid=conf_fFc5GfX4aTS... |
| 14 | Cart change invalidates prior confirmation ID | `CART_CHANGED_AFTER_PREVIEW` | `CART_CHANGED_AFTER_PREVIEW` | NO | PASS | added D0805 after preview |
| 15 | Cross-user confirmation/order isolation + replay block | `CONFIRMATION_OWNERSHIP_VIOLATION` | `CONFIRMATION_OWNERSHIP_VIOLATION` | NO | PASS | A orders=1, B orders=0, replay=CONFIRMATION_ALREADY_USED |
