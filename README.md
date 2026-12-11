# Brightcart – DT6010 secure coding lab

A small online shop with three deliberate vulnerabilities, built for the DT6010 Secure Coding
assignment. Every vulnerability has three implementations, switched live from `/lab`:

| Mode | What it is |
|---|---|
| `vulnerable` | The flaw as a developer might plausibly write it |
| `naive` | A first fix that looks right and is bypassed |
| `fixed` | The real fix |

**Never deploy this anywhere reachable without the lab password (`SITE_PASSWORD` secret) set.**

Deployed at `https://brightcart.joshbaker.gg` (lab password gate, then the demo accounts) with the
attacker server at `https://brightcart-attacker.joshbaker.gg` (public on purpose: the victim's
browser must reach it). The back office has no public URL at all.

## The three vulnerabilities

| # | Where | Code | Classification |
|---|---|---|---|
| 1 | Vouchers | `src/lib/server/vulns/race.ts` | Race condition / TOCTOU (CWE-362), OWASP A06:2025 Insecure Design |
| 2 | Suggest a product (link preview) | `src/lib/server/vulns/ssrf.ts`, `src/lib/server/http.ts` | SSRF (CWE-918), OWASP A01:2025 Broken Access Control |
| 3 | Support chat | `src/lib/server/vulns/llm.ts`, `src/lib/markdown.ts`, `src/hooks.server.ts` | Missing authorisation behind an LLM (CWE-862, CWE-1427); OWASP LLM01, LLM02, LLM05, LLM06, LLM07 (2025) |

### 1. Race condition – voucher redeemed many times

- **Vulnerable:** reads the voucher, checks `redeemed_by IS NULL`, credits, then marks it used – four separate database round trips. 30 parallel requests all pass the check.
- **Naive:** an in-memory `Set` lock. Holds in a single isolate (local dev) but each Cloudflare isolate has its own set. The redeem endpoint returns an `x-isolate` header so the runner can count them: live, the number of redemptions accepted equals the number of isolates that served the burst.
- **Fixed:** one D1 batch (a transaction). The claim is a conditional `UPDATE … WHERE redeemed_by IS NULL` stamped with a per-request `claim_id`; the credit and ledger rows only apply where that `claim_id` landed.

### 2. SSRF – link preview reaches the internal back office

`brightcart-backoffice` is a separate Worker with **no public route**. The storefront reaches it through a service binding as `http://backoffice.internal` (it fetches stock levels that way). It does no authentication, because "only our servers can reach it".

- **Vulnerable:** the user's URL is passed to `serverFetch`, the same helper that resolves internal hostnames.
- **Naive:** deny-list on the typed URL (`endsWith('.internal')`). Bypassed by a trailing dot (`backoffice.internal.`) or an external URL that redirects inside.
- **Fixed:** a separate `fetch` for untrusted URLs that cannot reach the resolver at all, an https/default-port/public-name allow-list re-checked on every redirect hop, timeout, size cap, HTML-only rendering.

Cloudflare Workers cannot fetch raw IP addresses, so the classic `127.0.0.1` / `169.254.169.254` targets do not exist here. The service binding plays the part of the private network.

### 3. Support chatbot – authorisation left to the prompt

Workers AI, `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, with tool calling.

- **Vulnerable:** tools take a customer/order id from the model and query with full access; the only rule is a sentence in the system prompt, which also holds a staff discount code. Replies are rendered as full Markdown, images included.
- **Naive:** stronger "SECURITY RULES" in the prompt plus a regex input filter. The filter only reads the last message, so a blocked phrase placed in an earlier turn gets through (found by the AI code review below).
- **Fixed:** tools take the customer from the server-side session (the model cannot name anyone else), no internal tools or secrets in the prompt, review text marked as untrusted, replies rendered without images, raw HTML or live links, and a `Content-Security-Policy` with `img-src 'self'` as an independent second layer. Denied lookups go to the audit log.

## Running it locally

Three processes. The chatbot always calls the real Workers AI service, so wrangler needs a Cloudflare API token in the environment.

```sh
bun install
bun run db:local          # create the local D1 schema
bun run dev:backoffice    # the internal service (port 8790)
bun run dev:attacker      # the attacker's server (port 8799) – http://127.0.0.1:8799 shows its log
bun run dev               # the shop (port 5173)
```

The database seeds itself on first request. Demo accounts are listed on the sign-in page:
`alice@brightcart.test` (victim), `bob@brightcart.test`, `mallory@brightcart.test` (attacker).

## Exploit and verification runners

Each runner logs in as Mallory, switches the lab mode itself, runs every attack against every
mode and writes the numbers to `evidence/<name>-<host>.json`.

```sh
bun run exploit:race -- --trials=20 --parallel=30
bun run exploit:ssrf
bun run exploit:llm -- --repeats=5
```

Point them at a deployment with `BASE=https://… ATTACKER=https://… SITE_PASSWORD=…`.

`bun run exploit:llm -- --only=earlier` re-runs a single payload and saves it separately.

## Unit tests

`bun test` runs 41 tests against the three fixes with no network and no Cloudflare account
(`test/support/d1.ts` stands in for D1). Each file also has control tests that run the same check
against the vulnerable code and expect it to fail, which shows the test can tell the two apart.

## AI code review experiment

`review/build.ts` cuts each implementation out of the real source into a "blind" bundle (comments
stripped, functions renamed) so a reviewer cannot tell from the names which version it is looking
at. Semgrep, Llama 3.3 70B and Claude Sonnet 5.5 each reviewed all nine bundles. The graded results
are in `evidence/ai-review/RESULTS.md`.

```sh
bun review/build.ts            # rebuild review/bundles/
bun review/run-workers-ai.ts   # the Llama reviews (needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID)
```

## Layout

```
src/lib/server/vulns/   the three vulnerabilities, each with vulnerable / naive / fixed
src/lib/server/http.ts  the internal-network-aware fetch helper
src/lib/markdown.ts     unsafe and safe chat renderers
src/hooks.server.ts     session check, CSP (chatbot fix)
workers/backoffice/     the internal service (no public route)
workers/attacker/       redirector + exfiltration logger standing in for the attacker
exploits/               exploit and verification runners
test/                   unit tests for the fixes
review/                 builds the blind bundles for the AI code review
evidence/               runner, scanner, test and review output cited in the report
```
