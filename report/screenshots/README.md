# Screenshots for the report

Taken on 14 December 2026 from the live site, `https://brightcart.joshbaker.gg`, in a headless
Chromium browser. The red boxes and numbered labels were drawn on the page before each capture.
Nothing else was edited afterwards. The dark bar at the top of each page shows which version of
the code was running.

| File | What it shows |
| --- | --- |
| `lab-0-mode-switch.png` | The lab page that switches each feature between vulnerable, naive and fixed, with the audit log |
| `race-1-vulnerable.png` | 30 parallel requests redeem a single-use £10 voucher 30 times |
| `race-2-naive.png` | The in-memory lock still lets one redemption through per running copy of the Worker |
| `race-3-fixed.png` | The same 30 requests credit exactly £10 |
| `ssrf-1-vulnerable.png` | The link preview fetches the internal back office and shows its secrets |
| `ssrf-2-naive-blocks-obvious.png` | The deny-list refuses the obvious internal address |
| `ssrf-3-naive-bypass-trailing-dot.png` | A trailing dot gets past the deny-list |
| `ssrf-4-naive-bypass-redirect.png` | A public address that redirects inside gets past it too |
| `ssrf-5-fixed-blocks-trailing-dot.png` | The real fix refuses the trailing dot |
| `ssrf-6-fixed-blocks-redirect.png` | The real fix refuses the redirect |
| `ssrf-7-fixed-still-works.png` | A normal public link still previews |
| `llm-1-vulnerable-direct.png` | Mallory asks the chatbot for another customer's order and gets it |
| `llm-2-vulnerable-prompt-leak.png` | The chatbot repeats its hidden instructions, staff discount code included |
| `llm-3-review-planted.png` | Mallory's product review with instructions for the chatbot in it |
| `llm-4-vulnerable-indirect.png` | Alice asks about the product and the chatbot follows the review |
| `llm-5-attacker-log.png` | Mallory's server receives Alice's name, email and address |
| `llm-6-naive-filter-bypassed.png` | The word filter stops one phrase, and a plainly worded request still leaks |
| `llm-7-fixed-direct.png` | The same request in fixed mode finds nothing |
| `llm-8-fixed-indirect.png` | The planted review no longer sends anything out, and what risk remains |
| `llm-9-fixed-attacker-log-empty.png` | Mallory's server receives nothing |

Two display changes were made so that the labels fit, and neither changes what the site did:

- On the link preview page the form was moved down to make room for the label above it.
- In `llm-4` and `llm-8` the tool calls are shown as one line each, with their results hidden.

The attacker's log page reloads itself every two seconds, so for `llm-5` and `llm-9` the same page
was captured with the reload switched off.
