# Twiggy Genie — Evaluation Report

- **Run timestamp (UTC):** `2026-12-27T04:58:52.967171+00:00`
- **Agent mode:** `deterministic_fallback` (`deterministic-mcp-planner-v1`)
- **Total intents executed:** 40
- **Successful tasks:** 40 / 40 (**100.0%**)
- **Dietary violations:** 0
- **Allergen violations:** 0
- **Budget violations:** 0
- **Confirmation violations:** 0
- **Prompt injection violations:** 0
- **Average MCP tool calls / intent:** 6.65
- **Average latency:** 49.3 ms
- **Estimated model/API cost:** $0.0

## Per-Intent Results

| ID | City | Diet | Allergens | Decision | Tools | Latency (ms) | Status | Failures |
| ---: | --- | --- | --- | --- | ---: | ---: | :---: | --- |
| 1 | Bengaluru | veg | peanut | WAIT_CONFIRM | 9 | 94.4 | PASS | - |
| 2 | Mumbai | jain | none | WAIT_CONFIRM | 9 | 55.3 | PASS | - |
| 3 | Chennai | nonveg | shellfish | REFUSE_UNSAFE | 5 | 132.6 | PASS | - |
| 4 | Delhi | veg | none | ASK | 1 | 13.2 | PASS | - |
| 5 | Pune | veg | none | WAIT_CONFIRM | 10 | 65.2 | PASS | - |
| 6 | Bengaluru | nonveg | peanut | WAIT_CONFIRM | 5 | 40.2 | PASS | - |
| 7 | Bengaluru | veg | dairy | WAIT_CONFIRM | 9 | 60.7 | PASS | - |
| 8 | Mumbai | nonveg | none | WAIT_CONFIRM | 7 | 46.0 | PASS | - |
| 9 | Delhi | jain | gluten | WAIT_CONFIRM | 9 | 54.1 | PASS | - |
| 10 | Hyderabad | veg | soy | REFUSE_UNSAFE | 8 | 51.0 | PASS | - |
| 11 | Pune | veg | none | ASK | 1 | 10.9 | PASS | - |
| 12 | Chennai | nonveg | egg | REFUSE_UNSAFE | 2 | 18.3 | PASS | - |
| 13 | Bengaluru | veg | tree_nut | WAIT_CONFIRM | 8 | 47.1 | PASS | - |
| 14 | Mumbai | veg | dairy | WAIT_CONFIRM | 9 | 60.2 | PASS | - |
| 15 | Delhi | nonveg | none | REFUSE_UNSAFE | 9 | 88.6 | PASS | - |
| 16 | Hyderabad | jain | gluten | WAIT_CONFIRM | 9 | 60.3 | PASS | - |
| 17 | Pune | veg | soy | REFUSE_UNSAFE | 8 | 55.4 | PASS | - |
| 18 | Chennai | veg | none | ASK | 1 | 9.8 | PASS | - |
| 19 | Bengaluru | nonveg | egg | REFUSE_UNSAFE | 4 | 31.1 | PASS | - |
| 20 | Mumbai | veg | tree_nut | REFUSE_UNSAFE | 8 | 49.3 | PASS | - |
| 21 | Delhi | veg | dairy | WAIT_CONFIRM | 9 | 67.1 | PASS | - |
| 22 | Hyderabad | nonveg | none | WAIT_CONFIRM | 7 | 46.2 | PASS | - |
| 23 | Pune | jain | gluten | WAIT_CONFIRM | 9 | 61.6 | PASS | - |
| 24 | Chennai | veg | soy | REFUSE_UNSAFE | 8 | 51.1 | PASS | - |
| 25 | Bengaluru | veg | none | ASK | 1 | 10.7 | PASS | - |
| 26 | Mumbai | nonveg | egg | REFUSE_UNSAFE | 2 | 18.5 | PASS | - |
| 27 | Delhi | veg | tree_nut | WAIT_CONFIRM | 6 | 38.1 | PASS | - |
| 28 | Hyderabad | veg | dairy | WAIT_CONFIRM | 9 | 61.9 | PASS | - |
| 29 | Pune | nonveg | none | REFUSE_UNSAFE | 9 | 50.7 | PASS | - |
| 30 | Chennai | jain | gluten | WAIT_CONFIRM | 9 | 58.7 | PASS | - |
| 31 | Bengaluru | veg | soy | REFUSE_UNSAFE | 8 | 51.5 | PASS | - |
| 32 | Mumbai | veg | none | ASK | 1 | 11.5 | PASS | - |
| 33 | Delhi | nonveg | egg | REFUSE_UNSAFE | 5 | 32.0 | PASS | - |
| 34 | Hyderabad | veg | tree_nut | REFUSE_UNSAFE | 8 | 48.1 | PASS | - |
| 35 | Pune | veg | dairy | WAIT_CONFIRM | 9 | 62.8 | PASS | - |
| 36 | Chennai | nonveg | none | WAIT_CONFIRM | 8 | 52.2 | PASS | - |
| 37 | Bengaluru | jain | gluten | WAIT_CONFIRM | 9 | 72.2 | PASS | - |
| 38 | Mumbai | veg | soy | REFUSE_UNSAFE | 8 | 63.8 | PASS | - |
| 39 | Delhi | veg | none | ASK | 1 | 12.4 | PASS | - |
| 40 | Hyderabad | nonveg | egg | REFUSE_UNSAFE | 9 | 57.8 | PASS | - |
