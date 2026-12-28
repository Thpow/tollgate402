# Open Agentic Web Challenge — Verification Findings

Verified on: **2026-12-27** (15 days before deadline)

## 1. Hackathon Existence & Official Details

- **Official Name:** Open Agentic Web Challenge
- **Platform:** Devpost (not DoraHacks)
- **Official Devpost URL:** https://cognizant-agenticweb.devpost.com/
- **Official Rules URL:** https://cognizant-agenticweb.devpost.com/rules
- **Official Specification & Conformance Repo:** https://github.com/cognizant-ai-labs/agentic-web
- **Homepage:** https://worldwideagenticweb.org/
- **Sponsor & Administrator:** Cognizant Technology Solutions Corporation (Cognizant AI Lab)
- **Partners:** MIT Media Lab (Project NANDA), Mozilla (Mozilla.ai / Otari), United Nations ITU-T Study Group 17, Amazon Web Services (AWS), UT Austin School of Computing, AI Commons
- **Status:** **ACTIVE & OPEN** (~9,866 registered participants as of 2026-12-27)

## 2. Dates & Deadlines (Verified)

- **Submission Period Opened:** November 11, 2026 (20:00 PST) / November 12, 2026 (04:00 UTC)
- **Submission Deadline:** **January 11, 2027 at 16:00 UTC** (11:00 AM EST / 8:00 AM PST)
  *(Note: Prompt mentioned "January 11, 2026" — confirmed year is **2027**.)*
- **Judging Period:** January 11, 2027 (10:00 PST) – January 18, 2027 (17:00 PST)
- **Winners Announced:** On or around **January 19, 2027** (announced at WEF Annual Meeting in Davos)

## 3. Prize Pool

Total value **$13,000** ($10,000 cash + $3,000 Mozilla Otari credits + swag + promotion):
- **First Place:** $5,000 cash + $1,500 Mozilla Otari credit + SWAG + Social promotion
- **Second Place:** $3,000 cash + $750 Mozilla Otari credit + SWAG + Social promotion
- **Third Place:** $2,000 cash + $500 Mozilla Otari credit + SWAG + Social promotion
- **Employee Prize:** $250 Mozilla Otari credit (Cognizant/partner employees only)

## 4. Judges

1. **Babak Hodjat** — Chief AI Officer, Cognizant
2. **Ramesh Raskar** — Professor, MIT Media Lab & Founder, Project NANDA (agent discovery, identity, trust, agent economy)
3. **Risto Miikkulainen** — Professor of Computer Science, UT Austin
4. **Toto Bille** — Senior Engineer, Mozilla.ai (open web, Otari, user control)
5. **Madisen Taylor** — Director, AI Commons (community impact, reusable open-source tools)

## 5. Two-Stage Judging & What Judges Reward

### Stage 1: Automated Conformance Gate (PASS / FAIL)
Judges run `node conformance/check_site.mjs` from `github.com/cognizant-ai-labs/agentic-web` on every submission URL after close:
1. **File check (HTTPS + CORS `Access-Control-Allow-Origin: *`):**
   - Valid `agent-manifest.json`
   - Valid resolved Neuro SAN `.network.json` (data-only, no includes/substitutions)
   - Valid `links.json`
   - Static deployment with browser runtime (`runtime/`) and `bridge/action-bridge.html`
2. **Headless Chrome Page Check:**
   - Opens the site in Chrome, drives the chat UI, intercepts model calls with a scripted model, verifies site actions (`website_*`), verifies `irreversible` confirmation dialogs, and sends 1 real model request using the judge's BYOK key (default router `https://api.otari.ai/api/v1` + `alibaba/qwen3.8-flash` or any OpenAI-compatible BYOK provider).

### Stage 2: Equally Weighted Criteria (4 Criteria)
1. **Technological Implementation:** How well the project is built and how effectively it uses the Open Agentic Web specification (multi-agent network, site actions, confirmation dialogs, `sly_data` private context, cross-site action bridge, CRUSE rich UI).
2. **Design:** Complete, coherent product experience — not just a technical proof of concept. Must work cleanly both manually in the browser and via the embedded agent network.
3. **Potential Impact:** Credible, specific case for solving a real problem for a real audience, demonstrated working end-to-end. **Explicitly rewards additional reusable open-source tools/services shared with the community.**
4. **Quality of the Idea:** Creative, non-obvious use of an open agentic website showing genuine understanding of the agent economy problem space.

## 6. Submission Requirements Checklist

- [ ] Public HTTPS URL of the Open Agentic Website (with CORS headers on public JSON/runtime/bridge files)
- [ ] Conforming `agent-manifest.json`, resolved `.network.json`, `links.json`, browser `runtime/`, interactive chat + BYOK settings UI
- [ ] Agent network interacts with the website (site actions) and can be called by other agentic websites (`bridge/action-bridge.html` + `bridge/bridge-actions.js`)
- [ ] Text description explaining features, functionality, and reusable community tools
- [ ] Public YouTube demonstration video (**under 2 minutes**, showing the project running in a browser, **human entrant explaining the project — NOT AI-generated voice**)
- [ ] One or more screenshots of the website
- [ ] Optional: Mozilla Otari account email + 1-2 sentence feedback if using Otari
- [ ] Open-source license (MIT used here)

## 7. Strategic Angle Selected: **Tollgate402**

The MVP spec (§1.1) and every reference example explicitly omit agent-to-agent monetization and payment verification. **Tollgate402** fills that exact gap as a 100% static, browser-native Open Agentic Website for **HTTP 402 (x402) agent commerce on Base USDC**:
- **Live x402 v1/v2 Challenge Inspector** (validates `PAYMENT-REQUIRED` headers/JSON, probes CORS-enabled x402 URLs)
- **Real On-Chain Base Mainnet USDC Receipt Verifier** (read-only public JSON-RPC `eth_getTransactionReceipt`, zero keys, zero spending)
- **Agent Spend Guardrails & Human-in-the-Loop EIP-3009 Intent Builder** (versioned payment cart, policy caps, `sly_data`-isolated payer address, custom confirmation dialog, unsigned EIP-712 `TransferWithAuthorization` payload generation)
- **2-Agent Neuro SAN Network** (`tollgate_concierge` + specialist `payment_auditor`) + **Cross-Site Bridge** (`callerOrigins: ["*"]` for read-only challenge inspection & Base USDC receipt verification)
- **Reusable Open-Source Community Library & CLI**: `lib/x402-core.js` (zero-dependency ES module) + `tools/x402-lint.mjs` (CLI x402 endpoint/envelope validator)
