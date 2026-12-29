# Devpost Submission Pack — Open Agentic Web Challenge

## Project Title
**Tollgate402 — Open Agentic x402 Commerce & Base USDC Receipt Workbench**

## Tagline (Short Description)
Browser-native Open Agentic Website & reusable ES module bringing HTTP 402 (x402) micropayment inspection, Base USDC receipt verification, spend guardrails, and human-approved EIP-3009 intents to the open agentic web.

## Built With
`html5`, `css3`, `javascript`, `neuro-san`, `open-agentic-web`, `x402`, `base`, `usdc`, `eip-3009`, `eip-712`, `json-rpc`, `mozilla-otari`

---

## Full Project Description (Paste into Devpost)

### Inspiration
The Open Agentic Web MVP specification lets agents discover, run in the browser, and delegate across websites without proprietary lock-in — while intentionally leaving agent-to-agent monetization, billing verification, and spend guardrails to the community (§1.1). At the same time, **HTTP 402 (`x402`)** is emerging as the open web's native protocol for pay-per-request agent services in Base USDC with zero API keys or subscriptions.

**Tollgate402** connects these two open standards into a complete, 100% static, non-custodial Open Agentic Website — plus a reusable zero-dependency library and CLI linter any agentic website builder can drop in today.

### What It Does
1. **x402 Service Catalog & Spend Guardrails:** Browse x402 v2 Base USDC agent services, set strict per-call and session USDC caps, and stage multi-service workflows into a versioned payment plan (`expectedVersion` + `expectedTotalAtomic` concurrency protection).
2. **Live x402 Challenge Inspector:** Paste any raw base64 `PAYMENT-REQUIRED` header or x402 v1/v2 JSON body — or probe a live CORS-enabled HTTPS x402 URL — to validate schema version, canonical Base USDC contract (`0x833589fcd6edb6e08f4c7c32d4f71b54bda02913`), `payTo` address, atomic pricing, and timeout bounds.
3. **Real On-Chain Base Mainnet USDC Receipt Verifier:** Verify any Base Mainnet transaction hash directly from the browser using read-only public Base JSON-RPC (`https://mainnet.base.org` / `https://base.publicnode.com`) — parsing ERC-20 `Transfer` logs, execution status, recipient match, minimum amount, and block confirmations with zero API keys or wallets.
4. **Human-in-the-Loop EIP-3009 Payment Intents (2-Agent Network):**
   - `tollgate_concierge` (front agent) answers catalog questions, inspects challenges, verifies receipts, updates spend caps, and stages plans.
   - `payment_auditor` (specialist agent) isolates the `irreversible` `approve_payment_plan` action, verifying policy compliance before opening a custom browser confirmation dialog showing items, total USDC, recipients, network, and remaining budget. Approving emits an **unsigned EIP-712 `TransferWithAuthorization` (EIP-3009)** payload ready for external wallet signing — never touching private keys or moving funds.
   - The public deployment opens in a clearly labeled **zero-key deterministic browser demo**, so judges can test the complete two-agent flow immediately; adding a visitor's own supported provider key upgrades the same network to real BYOK inference without any backend.
5. **Cross-Site Agent Bridge:** Shares `get_workbench_state`, `inspect_x402_challenge`, and `verify_base_usdc_receipt` via `bridge/action-bridge.html` (`callerOrigins: ["*"]`), allowing any other Open Agentic Website to call Tollgate402 to validate an x402 header or verify a Base USDC receipt.

### Reusable Community Tools Shared
- **`lib/x402-core.js`** (MIT, zero dependencies, browser + Node 22+): drop-in ES module for x402 v1/v2 parsing/validation, spend-policy enforcement, EIP-3009 typed-data construction, and Base Mainnet USDC receipt verification.
- **`tools/x402-lint.mjs`** (MIT, zero dependencies): CLI validator for linting x402 envelopes, live 402 endpoints, and Base USDC receipts.

### How We Built It & Conformance Verification
- Built with pure standard web technologies (HTML5, CSS3, ES Modules, JSON, Neuro SAN HOCON) and the Open Agentic Web browser runtime (`runtime/`).
- Passed all unit/integration tests (`node --test "tests/*.test.mjs"` — 15/15 passing), `build_network.mjs --check`, `check_partner.mjs`, and the official Stage 1 conformance checker (`conformance/check_site.mjs` — **PASS** across all file checks and headless Chrome multi-agent page checks).
- The zero-key browser demo was also verified end-to-end in Chromium: catalog answer, multi-service staging, two-agent delegation, human confirmation dialog, and unsigned EIP-3009 intent generation.

---

## 2-Minute Demo Video Script (Human Voice Required by Rules)

*(Remember Devpost rules: under 2 minutes, show the project running in a real web browser, human entrant explaining — NO AI-generated voice, upload publicly to YouTube.)*

- **0:00–0:20 (Hook & Problem):** "Hi, I'm Thomas. The Open Agentic Web lets browser agents discover and collaborate across open websites — but once agents start paying each other for APIs via HTTP 402, how do users stay in control of spend and verify on-chain settlement? That's why I built **Tollgate402**, a 100% static Open Agentic Website for x402 commerce on Base USDC."
- **0:20–0:50 (Live Catalog, Guardrails & Inspector):** *(Show browser on Tollgate402)* "Every tool works directly on the page and through the embedded two-agent network. Here's our x402 service catalog priced in Base USDC. Let's click *Inspect 402* on Base USDC Receipt Verify — it decodes the canonical x402 v2 base64 `PAYMENT-REQUIRED` header, checks the Base USDC contract address, recipient, and timeout."
- **0:50–1:15 (On-Chain Base Receipt Verifier):** *(Scroll to Base USDC Verifier)* "Below, any user or agent can paste a real Base Mainnet transaction hash to verify ERC-20 USDC Transfer logs and confirmations directly over public Base JSON-RPC — zero backend, zero API keys."
- **1:15–1:45 (Multi-Agent Network & Confirmation Dialog):** *(Scroll to Ask Tollgate402; the public demo works immediately in clearly labeled zero-key mock mode, or configure a BYOK key first for live-model inference)* "Down here is our two-agent Neuro SAN network running entirely in the browser. I'll ask `tollgate_concierge` to stage two services and issue an EIP-3009 payment intent. Notice it delegates the irreversible action to `payment_auditor`, which checks my USDC spend caps and opens a clear browser confirmation dialog before generating an unsigned EIP-712 `TransferWithAuthorization` payload — never touching private keys."
- **1:45–1:58 (Community Reuse & Close):** "Other agentic websites can also call Tollgate402 via its cross-site action bridge, and developers can reuse our zero-dependency `lib/x402-core.js` library and `x402-lint` CLI under the MIT license. Thanks for watching!"

---

## Deployment Status — Completed 2026-12-29

1. **Public GitHub repo:** https://github.com/Thpow/tollgate402
2. **Live public HTTPS static site:** https://thpow.github.io/tollgate402/
3. **Official Stage 1 conformance:** **PASS** against the live GitHub Pages URL, including all required published-file checks and the headless-Chrome multi-agent page checks. The optional real-model probe was skipped only because no Otari key was supplied to the checker.
4. **Unit/integration tests:** `node --test tests/*.test.mjs` passes 15/15.
5. **Zero-key judge flow:** the live site opens in deterministic browser mock mode, so the complete multi-agent workflow can be tested without an API key; BYOK upgrades it to real model inference.

## Exact Remaining Manual Steps for Thomas

1. **Record & upload a <2-minute YouTube video** (public visibility, your own voice, following the script above).
2. **Submit on Devpost** at https://cognizant-agenticweb.devpost.com/ **before January 11, 2027 at 16:00 UTC**:
   - Live URL: `https://thpow.github.io/tollgate402/`
   - GitHub repo: `https://github.com/Thpow/tollgate402`
   - YouTube link, description from above, and screenshots `screenshots/01-workbench-catalog-plan.png`, `screenshots/02-inspector-verifier.png`, and `screenshots/03-agent-assistant.png`.
   - If using Mozilla Otari, include your Otari account email and a 1–2 sentence feedback note.
