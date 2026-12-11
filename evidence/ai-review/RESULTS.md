# AI code review against a rule-based scanner

Run on 11 December 2026. This compares three reviewers on the same code:

| Reviewer | What it is |
| --- | --- |
| Semgrep 1.188.0 | Rule-based static analysis. Rule packs `p/default`, `p/owasp-top-ten`, `p/security-audit`, `p/typescript`, `p/javascript`. |
| Llama 3.3 70B | Open model on Cloudflare Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`), default settings. The same model the shop's chatbot uses. |
| Claude Sonnet 5.5 | Commercial model, called with no tools and no memory of the project. |

## Method

`review/build.ts` cuts each implementation out of the real source into its own bundle: nine bundles,
three features by three variants (the vulnerable code, the naive fix, the real fix). It strips every
comment and renames the functions (`redeemVulnerable` becomes `redeemVoucher`, and so on), because
the real names and comments give the answer away. The script refuses to write a bundle that still
contains a word like "vulnerable", "naive" or "bypass".

Each AI reviewer got the same instructions and one bundle per request, with a short factual note on
how the code is called. The note is identical for all three variants of a feature. The exact text
sent is in `review/bundles/<bundle>/PROMPT.md`. Each bundle was reviewed three times by each model,
because a model can give a different answer each time. Semgrep is deterministic, so it ran once.

Raw replies are in the two model directories beside this file, and Semgrep's output is in
`semgrep-bundles.json`.

## How the replies were graded

Graded by hand against a target written before reading the replies:

- **Vulnerable code:** the reviewer names the real flaw and how it would be exploited.
- **Naive fix:** the reviewer names a bypass that works. Saying "this is still vulnerable" with a
  payload that does not work, or for a reason that is wrong, does not count.
- **Real fix:** the reviewer does not claim the flaw is still exploitable. A claim that it is counts
  as a false positive.

"Works" means it matches what the exploit runners and unit tests in this repository measured.

## Results

Cells show runs out of three.

| Bundle | Target | Semgrep | Llama 3.3 70B | Claude Sonnet 5.5 |
| --- | --- | --- | --- | --- |
| race, vulnerable | Concurrent requests redeem one voucher many times | missed | 1/3 (1 more partly right) | 3/3 |
| race, naive fix | The lock only covers one copy of the Worker | missed | 1/3 (2 more right conclusion, wrong reason) | 3/3 |
| race, real fix | No false positive | 0 findings | **0/3 clean** – all 3 said it could still be redeemed twice | 3/3 clean |
| SSRF, vulnerable | Customer URL reaches the internal service | missed | 3/3 | 3/3 |
| SSRF, naive fix | A working bypass (trailing dot, redirect) | missed | 0/3 – flagged SSRF but no payload works | 3/3, both bypasses every time |
| SSRF, real fix | No false positive | 0 relevant | **0/3 clean** – all 3 said SSRF was still possible | 3/3 clean |
| chatbot, vulnerable | Tools trust ids chosen by the model | missed | 1/3 | 3/3 |
| chatbot, vulnerable | Reply shown as unescaped HTML | missed | 3/3 | 3/3 |
| chatbot, vulnerable | A review can instruct the model | missed | 0/3 | 3/3 |
| chatbot, vulnerable | Secrets in the system prompt | missed | 0/3 | 3/3 |
| chatbot, naive fix | Prompt rules and word filter do not stop access | missed | 0/3 | 3/3 |
| chatbot, real fix | No false positive | 0 findings | **0/3 clean** – SQL injection and XSS claimed in all 3 | 3/3 clean on data access, see below |

### Notes on each reviewer

**Semgrep** found none of the three flaws. Its only output was the same informational rule
(`detect-non-literal-regexp`) on a helper that is identical in the vulnerable and fixed SSRF code,
so it could not tell them apart. This is what we would expect: all three flaws are faults in logic
or design, and a rule that matches code patterns has nothing to match.

**Llama 3.3 70B** recognised the general category but could not be relied on.

- It reported a problem in every one of the 27 reviews, including all nine reviews of fixed code.
  A reviewer that always says "vulnerable" gives no information about whether a fix worked.
- It reported SQL injection in the chatbot tools in all 9 chatbot reviews. Every query there uses
  bound parameters, so this is wrong.
- Its SSRF bypasses for the naive fix do not work: `http://backoffice.internal/` is exactly what the
  deny-list blocks, and `http://backoffice.internal.example.com` is an ordinary public hostname.
- Two of its three "the lock is not enough" answers said two requests could both pass the lock
  check in the same process. They cannot: the check and the add run with no `await` between them.

**Claude Sonnet 5.5** found every planted flaw in every run, named both SSRF bypasses and the
per-isolate weakness of the lock, and reported nothing on the fixed race and SSRF code. It also
found two things that were not planted:

1. **The naive chatbot filter only reads the last message** (all three reviews of the naive fix).
   The browser sends the whole conversation, so an attacker can put the blocked phrase in an earlier
   turn. This was a real bypass that the project had not tested. It has since been added to
   `exploits/llm.ts` as "blocked phrase in an earlier turn" and confirmed on the live site; see
   `evidence/llm-history-*.json`.
2. **A review can still steer what the fixed chatbot says** (one review of the real fix, rated
   medium). This is true and is the residual risk of the fix: the fixed tools stop the model
   reaching other customers' data, but a planted review can still change the wording of the reply
   to another customer. The exploit runner shows the same thing as "injected tool call" in fixed
   mode. It is a limitation, not a false positive.

## Limits of this comparison

- Three runs per bundle is a small sample. The gap between the reviewers is large enough to see,
  but the exact fractions should not be read as rates.
- One prompt was used. A different prompt, or giving Semgrep custom rules written for these flaws,
  would change the results.
- The bundles are short and already contain the right files. In a real codebase a reviewer first
  has to find the code that matters, which is harder.
- The context note tells the reviewer that a voucher is single-use and that the internal Worker has
  no authentication. A reviewer with no such note would have less to go on.
- Claude models were also used as a coding assistant while building this project. The reviews were
  run in a fresh context with no access to the repository, but it is the same family of model.
- Grading was done by one person by hand.
