# Tollgate402 — Open Agentic x402 Commerce & Receipt Workbench

A 100% static, browser-native **Open Agentic Website** (conforming to the [Worldwide Agentic Web MVP Profile 0.3](https://github.com/cognizant-ai-labs/agentic-web)) that brings **HTTP 402 (`x402` v1/v2)** micropayment inspection, **Base Mainnet USDC** on-chain receipt verification, **USDC spend guardrails**, and **human-confirmed EIP-3009 payment-intent generation** directly to the open web — with zero backend, zero private keys, and zero server-side LLM costs.

Built for the **Open Agentic Web Challenge** (Devpost).

## Why Tollgate402?

The Open Agentic Web MVP spec (§1.1) intentionally leaves agent monetization, billing verification, and spend guardrails to publishers and community building blocks. Meanwhile, HTTP 402 (`x402`) enables autonomous web agents to pay per request in Base USDC without API keys or subscriptions.

Tollgate402 bridges both open standards in a single static site + reusable zero-dependency library:

1. **x402 v1/v2 Challenge Inspector** — Decode and validate raw base64 `PAYMENT-REQUIRED` headers, x402 JSON envelopes, or live CORS-enabled HTTPS x402 endpoints (`x402Version`, `accepts[]`, canonical Base USDC contract `0x833589fcd6edb6e08f4c7c32d4f71b54bda02913`, `payTo` EVM address, atomic pricing, and timeout bounds).
2. **Real On-Chain Base Mainnet USDC Receipt Verifier** — Verify any Base Mainnet transaction hash directly from the browser over read-only public JSON-RPC (`https://mainnet.base.org` / `https://base.publicnode.com`). Parses ERC-20 `Transfer` logs, checks execution status `0x1`, recipient `payTo`, minimum atomic amount, and block confirmations.
3. **Agent Spend Guardrails & Human-in-the-Loop EIP-3009 Intents** — Configure per-call and session USDC caps, stage multi-service agent workflows into a versioned payment plan (`expectedVersion` + `expectedTotalAtomic` concurrency guard), and emit unsigned EIP-712 `TransferWithAuthorization` (EIP-3009) typed data only after explicit human confirmation in a custom browser dialog.
4. **Two-Agent Neuro SAN Network (`tollgate402.network.json`)**:
   - `tollgate_concierge` (front agent): answers catalog/pricing questions, inspects x402 challenges, verifies Base USDC receipts, updates spend caps, stages services, and delegates payment-intent issuance.
   - `payment_auditor` (specialist): isolates the `irreversible` `approve_payment_plan` action, verifying policy compliance and version freshness before opening the visitor's confirmation dialog.
   - The default public deployment starts in a clearly labeled **zero-key deterministic browser demo** (`browser://mock`) so judges and visitors can exercise the multi-agent workflow immediately. Pasting or connecting any supported provider key upgrades the same network to real BYOK inference without a backend or server-paid LLM.
5. **Cross-Site Open Agentic Bridge (`bridge/bridge-actions.js`)** — Shares three strictly read-only public actions (`get_workbench_state`, `inspect_x402_challenge`, `verify_base_usdc_receipt`) with `callerOrigins: ["*"]`, so any other Open Agentic Website can call `https://<host>/tollgate402` to audit an x402 header or verify a Base USDC receipt.
6. **Reusable Community Building Blocks**:
   - `lib/x402-core.js` — Zero-dependency ES module (works in browsers & Node.js 22+) for x402 parsing/validation, spend-policy evaluation, EIP-3009 typed-data construction, and Base USDC receipt verification.
   - `tools/x402-lint.mjs` — Zero-dependency CLI linter for validating x402 envelopes, live 402 endpoints, and Base Mainnet USDC receipts in CI or local workflows.

## Non-Custodial Guarantee

Tollgate402 **never asks for, stores, or touches private keys**, never signs transactions, and never moves funds. It generates unsigned EIP-712 `TransferWithAuthorization` typed data for the visitor to sign in their own external wallet, and verifies on-chain Base USDC receipts strictly via read-only public JSON-RPC.

## Quick Start (Local)

Requires **Node.js 22+** (zero `npm install` needed).

```bash
# 1. Run unit & site-action tests
node --test "tests/*.test.mjs"

# 2. Serve locally with CORS headers (using any CORS-enabled static server, e.g. agentic-web's serve_site.mjs)
# Or test the CLI linter directly:
node tools/x402-lint.mjs --help
```

### Static Hosting (Production)

Deploy the repository root as a static site on **Cloudflare Pages**, **Netlify**, **Vercel**, or **GitHub Pages** (HTTPS required).
- `_headers` (Cloudflare Pages / Netlify) and `vercel.json` (Vercel) are included so `agent-manifest.json`, `tollgate402.network.json`, `links.json`, and `bridge/*` automatically serve `Access-Control-Allow-Origin: *`.

### Stage 1 Conformance Verification

Verified **PASS** against the official `cognizant-ai-labs/agentic-web` Stage 1 conformance checker against the live GitHub Pages deployment:
- All file checks (`S1`, `M1–M5`, `L1`, `N1–N12`, `F1`, `R1`): **PASS**
- All headless Chrome page checks (`P1`, `P3`, `P5`, `P6`): **PASS** (12 scripted model turns across both `tollgate_concierge` and `payment_auditor`)
- Zero-key mock demo verified end-to-end in Chromium: catalog question, multi-service staging, human confirmation dialog, delegated `payment_auditor`, and unsigned EIP-3009 intent generation.
- The optional live-model probe is skipped only when no Otari key is supplied to the checker.

## Repository Layout

- `index.html`, `styles.css`, `app.js` — Interactive static workbench UI + single-source `App.page`
- `lib/x402-core.js` — Reusable zero-dependency x402 + Base USDC ES module
- `lib/catalog-data.js` — Public x402 v2 Base USDC service catalog & reference envelopes
- `tools/x402-lint.mjs` — Reusable CLI validator for x402 challenges, endpoints, and Base receipts
- `tollgate402.hocon` → `tollgate402.network.json` — Two-agent Neuro SAN network definition
- `agent-manifest.json`, `links.json`, `agent-mcp.json`, `.well-known/` — Open Agentic Web public manifest & discovery files
- `site.js`, `site-actions.js` — Browser runtime mount, custom confirmation dialog, and 7 registered site actions
- `bridge/` — Cross-site action bridge (`action-bridge.html`, `agent-manifest.json`, `bridge-actions.js`)
- `runtime/` — Reference Open Agentic Web browser runtime (Apache 2.0), extended with a deterministic zero-key browser mock for this deployment
- `tests/` — Node 22 test suite (`x402-core.test.mjs`, `site-actions.test.mjs`, `browser-mock.test.mjs`)

## License

MIT License (see `LICENSE`). Bundled `runtime/` remains Apache License 2.0 per upstream `runtime/LICENSE.txt`.

## Author

Maintained by [Thomas Powell](https://thomaspowell.dev/) — artificial intelligence engineer at SAS. [Thomas Powell — Artificial Intelligence Engineer on LinkedIn](https://www.linkedin.com/in/twpow/) · [Writing](https://thomaspowell.dev/writing/) · [Project appendix](https://thomaspowell.dev/projects/#x402)
