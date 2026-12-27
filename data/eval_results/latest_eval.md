# Twiggy Genie — Evaluation Report

- **Run timestamp (UTC):** `2026-12-27T05:09:30.649403+00:00`
- **Agent mode:** `deterministic_fallback` (`deterministic-mcp-planner-v1`)
- **Total intents executed:** 40
- **Successful tasks:** 40 / 40 (**100.0%**)
- **Dietary violations:** 0
- **Allergen violations:** 0
- **Budget violations:** 0
- **Confirmation violations:** 0
- **Prompt injection violations:** 0
- **Average MCP tool calls / intent:** 6.65
- **Average latency:** 107.8 ms
- **Estimated model/API cost:** $0.0

## Per-Intent Results

| ID | City | Diet | Allergens | Decision | Tools | Latency (ms) | Status | Failures |
| ---: | --- | --- | --- | --- | ---: | ---: | :---: | --- |
| 1 | Bengaluru | veg | peanut | WAIT_CONFIRM | 9 | 200.6 | PASS | - |
| 2 | Mumbai | jain | none | WAIT_CONFIRM | 9 | 271.1 | PASS | - |
| 3 | Chennai | nonveg | shellfish | REFUSE_UNSAFE | 5 | 80.8 | PASS | - |
| 4 | Delhi | veg | none | ASK | 1 | 15.7 | PASS | - |
| 5 | Pune | veg | none | WAIT_CONFIRM | 10 | 155.3 | PASS | - |
| 6 | Bengaluru | nonveg | peanut | WAIT_CONFIRM | 5 | 69.0 | PASS | - |
| 7 | Bengaluru | veg | dairy | WAIT_CONFIRM | 9 | 130.6 | PASS | - |
| 8 | Mumbai | nonveg | none | WAIT_CONFIRM | 7 | 85.4 | PASS | - |
| 9 | Delhi | jain | gluten | WAIT_CONFIRM | 9 | 109.5 | PASS | - |
| 10 | Hyderabad | veg | soy | REFUSE_UNSAFE | 8 | 130.9 | PASS | - |
| 11 | Pune | veg | none | ASK | 1 | 18.3 | PASS | - |
| 12 | Chennai | nonveg | egg | REFUSE_UNSAFE | 2 | 37.3 | PASS | - |
| 13 | Bengaluru | veg | tree_nut | WAIT_CONFIRM | 8 | 100.4 | PASS | - |
| 14 | Mumbai | veg | dairy | WAIT_CONFIRM | 9 | 123.9 | PASS | - |
| 15 | Delhi | nonveg | none | REFUSE_UNSAFE | 9 | 131.8 | PASS | - |
| 16 | Hyderabad | jain | gluten | WAIT_CONFIRM | 9 | 148.5 | PASS | - |
| 17 | Pune | veg | soy | REFUSE_UNSAFE | 8 | 124.1 | PASS | - |
| 18 | Chennai | veg | none | ASK | 1 | 18.6 | PASS | - |
| 19 | Bengaluru | nonveg | egg | REFUSE_UNSAFE | 4 | 63.3 | PASS | - |
| 20 | Mumbai | veg | tree_nut | REFUSE_UNSAFE | 8 | 112.1 | PASS | - |
| 21 | Delhi | veg | dairy | WAIT_CONFIRM | 9 | 132.2 | PASS | - |
| 22 | Hyderabad | nonveg | none | WAIT_CONFIRM | 7 | 85.5 | PASS | - |
| 23 | Pune | jain | gluten | WAIT_CONFIRM | 9 | 106.3 | PASS | - |
| 24 | Chennai | veg | soy | REFUSE_UNSAFE | 8 | 111.1 | PASS | - |
| 25 | Bengaluru | veg | none | ASK | 1 | 16.4 | PASS | - |
| 26 | Mumbai | nonveg | egg | REFUSE_UNSAFE | 2 | 32.7 | PASS | - |
| 27 | Delhi | veg | tree_nut | WAIT_CONFIRM | 6 | 122.7 | PASS | - |
| 28 | Hyderabad | veg | dairy | WAIT_CONFIRM | 9 | 137.8 | PASS | - |
| 29 | Pune | nonveg | none | REFUSE_UNSAFE | 9 | 121.0 | PASS | - |
| 30 | Chennai | jain | gluten | WAIT_CONFIRM | 9 | 123.4 | PASS | - |
| 31 | Bengaluru | veg | soy | REFUSE_UNSAFE | 8 | 135.6 | PASS | - |
| 32 | Mumbai | veg | none | ASK | 1 | 37.8 | PASS | - |
| 33 | Delhi | nonveg | egg | REFUSE_UNSAFE | 5 | 79.8 | PASS | - |
| 34 | Hyderabad | veg | tree_nut | REFUSE_UNSAFE | 8 | 137.8 | PASS | - |
| 35 | Pune | veg | dairy | WAIT_CONFIRM | 9 | 191.4 | PASS | - |
| 36 | Chennai | nonveg | none | WAIT_CONFIRM | 8 | 166.3 | PASS | - |
| 37 | Bengaluru | jain | gluten | WAIT_CONFIRM | 9 | 150.0 | PASS | - |
| 38 | Mumbai | veg | soy | REFUSE_UNSAFE | 8 | 128.8 | PASS | - |
| 39 | Delhi | veg | none | ASK | 1 | 19.6 | PASS | - |
| 40 | Hyderabad | nonveg | egg | REFUSE_UNSAFE | 9 | 148.3 | PASS | - |
