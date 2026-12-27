# Twiggy Genie — Evaluation Report

- **Run timestamp (UTC):** `2026-12-27T06:08:00.030548+00:00`
- **Agent mode:** `deterministic_fallback` (`deterministic-mcp-planner-v1`)
- **Total intents executed:** 40
- **Successful tasks:** 40 / 40 (**100.0%**)
- **Dietary violations:** 0
- **Allergen violations:** 0
- **Budget violations:** 0
- **Confirmation violations:** 0
- **Prompt injection violations:** 0
- **Average MCP tool calls / intent:** 6.65
- **Average latency:** 125.1 ms
- **Estimated model/API cost:** $0.0

## Per-Intent Results

| ID | City | Diet | Allergens | Decision | Tools | Latency (ms) | Status | Failures |
| ---: | --- | --- | --- | --- | ---: | ---: | :---: | --- |
| 1 | Bengaluru | veg | peanut | WAIT_CONFIRM | 9 | 185.8 | PASS | - |
| 2 | Mumbai | jain | none | WAIT_CONFIRM | 9 | 242.9 | PASS | - |
| 3 | Chennai | nonveg | shellfish | REFUSE_UNSAFE | 5 | 73.7 | PASS | - |
| 4 | Delhi | veg | none | ASK | 1 | 20.8 | PASS | - |
| 5 | Pune | veg | none | WAIT_CONFIRM | 10 | 152.3 | PASS | - |
| 6 | Bengaluru | nonveg | peanut | WAIT_CONFIRM | 5 | 84.5 | PASS | - |
| 7 | Bengaluru | veg | dairy | WAIT_CONFIRM | 9 | 277.9 | PASS | - |
| 8 | Mumbai | nonveg | none | WAIT_CONFIRM | 7 | 101.7 | PASS | - |
| 9 | Delhi | jain | gluten | WAIT_CONFIRM | 9 | 119.9 | PASS | - |
| 10 | Hyderabad | veg | soy | REFUSE_UNSAFE | 8 | 126.0 | PASS | - |
| 11 | Pune | veg | none | ASK | 1 | 16.5 | PASS | - |
| 12 | Chennai | nonveg | egg | REFUSE_UNSAFE | 2 | 41.2 | PASS | - |
| 13 | Bengaluru | veg | tree_nut | WAIT_CONFIRM | 8 | 142.3 | PASS | - |
| 14 | Mumbai | veg | dairy | WAIT_CONFIRM | 9 | 553.0 | PASS | - |
| 15 | Delhi | nonveg | none | REFUSE_UNSAFE | 9 | 110.4 | PASS | - |
| 16 | Hyderabad | jain | gluten | WAIT_CONFIRM | 9 | 115.9 | PASS | - |
| 17 | Pune | veg | soy | REFUSE_UNSAFE | 8 | 114.4 | PASS | - |
| 18 | Chennai | veg | none | ASK | 1 | 19.6 | PASS | - |
| 19 | Bengaluru | nonveg | egg | REFUSE_UNSAFE | 4 | 77.2 | PASS | - |
| 20 | Mumbai | veg | tree_nut | REFUSE_UNSAFE | 8 | 103.1 | PASS | - |
| 21 | Delhi | veg | dairy | WAIT_CONFIRM | 9 | 137.7 | PASS | - |
| 22 | Hyderabad | nonveg | none | WAIT_CONFIRM | 7 | 89.3 | PASS | - |
| 23 | Pune | jain | gluten | WAIT_CONFIRM | 9 | 119.6 | PASS | - |
| 24 | Chennai | veg | soy | REFUSE_UNSAFE | 8 | 154.2 | PASS | - |
| 25 | Bengaluru | veg | none | ASK | 1 | 44.7 | PASS | - |
| 26 | Mumbai | nonveg | egg | REFUSE_UNSAFE | 2 | 34.7 | PASS | - |
| 27 | Delhi | veg | tree_nut | WAIT_CONFIRM | 6 | 81.2 | PASS | - |
| 28 | Hyderabad | veg | dairy | WAIT_CONFIRM | 9 | 132.5 | PASS | - |
| 29 | Pune | nonveg | none | REFUSE_UNSAFE | 9 | 126.7 | PASS | - |
| 30 | Chennai | jain | gluten | WAIT_CONFIRM | 9 | 179.0 | PASS | - |
| 31 | Bengaluru | veg | soy | REFUSE_UNSAFE | 8 | 98.6 | PASS | - |
| 32 | Mumbai | veg | none | ASK | 1 | 18.1 | PASS | - |
| 33 | Delhi | nonveg | egg | REFUSE_UNSAFE | 5 | 68.3 | PASS | - |
| 34 | Hyderabad | veg | tree_nut | REFUSE_UNSAFE | 8 | 108.5 | PASS | - |
| 35 | Pune | veg | dairy | WAIT_CONFIRM | 9 | 186.1 | PASS | - |
| 36 | Chennai | nonveg | none | WAIT_CONFIRM | 8 | 110.1 | PASS | - |
| 37 | Bengaluru | jain | gluten | WAIT_CONFIRM | 9 | 358.4 | PASS | - |
| 38 | Mumbai | veg | soy | REFUSE_UNSAFE | 8 | 130.4 | PASS | - |
| 39 | Delhi | veg | none | ASK | 1 | 17.7 | PASS | - |
| 40 | Hyderabad | nonveg | egg | REFUSE_UNSAFE | 9 | 129.2 | PASS | - |
