/**
 * Tollgate402 — catalog-data.js
 * Public x402 v2 service catalog & reference envelopes (Base Mainnet USDC).
 * Shared by the page UI (app.js) and the cross-site action bridge (bridge/bridge-actions.js).
 * License: MIT
 */

import { BASE_NETWORK_CAIP, BASE_USDC_ADDRESS, encodeX402Header } from "./x402-core.js";

// Public reference service provider address (read-only example payout destination; no funds moved by Tollgate402)
export const REFERENCE_PAY_TO = "0x5054cdba62bab753eb1de70d03ed82ba8d334437";

export const SERVICE_CATALOG = Object.freeze([
  {
    id: "base-usdc-receipt-verify",
    name: "Base USDC Receipt Verify",
    category: "Verification",
    summary: "Independent on-chain ERC-20 USDC Transfer log verification on Base Mainnet.",
    endpointPath: "/x402/base-usdc-receipt-verify",
    method: "GET",
    queryExample: "?hash=0x...&pay_to=0x...&min_amount_atomic=5000",
    amountAtomic: "5000",
    priceLabel: "$0.0050 USDC",
    network: BASE_NETWORK_CAIP,
    asset: BASE_USDC_ADDRESS,
    payTo: REFERENCE_PAY_TO,
    maxTimeoutSeconds: 60,
    slaNote: "Read-only public Base RPC evidence; zero wallet access.",
  },
  {
    id: "weather-forecast-brief",
    name: "Weather Forecast Brief",
    category: "Geospatial",
    summary: "Commercial-licensed NOAA/NWS & MET Norway forecast brief for coordinates.",
    endpointPath: "/x402/weather-forecast-brief",
    method: "GET",
    queryExample: "?lat=42.3601&lon=-71.0589",
    amountAtomic: "10000",
    priceLabel: "$0.0100 USDC",
    network: BASE_NETWORK_CAIP,
    asset: BASE_USDC_ADDRESS,
    payTo: REFERENCE_PAY_TO,
    maxTimeoutSeconds: 60,
    slaNote: "Attribution-compliant public meteorological upstreams.",
  },
  {
    id: "grid-scarcity-pulse",
    name: "Grid Scarcity Pulse",
    category: "Energy",
    summary: "Real-time regional electricity grid reserve margin & scarcity signal.",
    endpointPath: "/x402/grid-scarcity-pulse",
    method: "GET",
    queryExample: "?region=ERCOT",
    amountAtomic: "15000",
    priceLabel: "$0.0150 USDC",
    network: BASE_NETWORK_CAIP,
    asset: BASE_USDC_ADDRESS,
    payTo: REFERENCE_PAY_TO,
    maxTimeoutSeconds: 90,
    slaNote: "Structured JSON output for autonomous scheduling agents.",
  },
  {
    id: "ofac-sanctions-screen",
    name: "OFAC Sanctions Screen",
    category: "Compliance",
    summary: "Screens entity names or EVM addresses against public U.S. Treasury SDN lists.",
    endpointPath: "/x402/ofac-sanctions-screen",
    method: "GET",
    queryExample: "?query=0x5054cdba62bab753eb1de70d03ed82ba8d334437",
    amountAtomic: "20000",
    priceLabel: "$0.0200 USDC",
    network: BASE_NETWORK_CAIP,
    asset: BASE_USDC_ADDRESS,
    payTo: REFERENCE_PAY_TO,
    maxTimeoutSeconds: 60,
    slaNote: "Deterministic match report before releasing agent payments.",
  },
  {
    id: "tech-surface-scan",
    name: "Tech Surface Scan",
    category: "Web Discovery",
    summary: "Audits a public origin for Open Agentic Web manifests, CORS, and x402 headers.",
    endpointPath: "/x402/tech-surface-scan",
    method: "GET",
    queryExample: "?url=https://worldwideagenticweb.org",
    amountAtomic: "25000",
    priceLabel: "$0.0250 USDC",
    network: BASE_NETWORK_CAIP,
    asset: BASE_USDC_ADDRESS,
    payTo: REFERENCE_PAY_TO,
    maxTimeoutSeconds: 120,
    slaNote: "Non-intrusive passive HTTP/header inspection only.",
  },
]);

export function getServiceById(id) {
  return SERVICE_CATALOG.find((s) => s.id === id) || null;
}

export function buildReferenceEnvelope(service) {
  const resourceUrl = `https://x402.tollgate402.example${service.endpointPath}`;
  return {
    x402Version: 2,
    error: "Payment Required",
    resource: {
      url: resourceUrl,
      description: service.summary,
      mimeType: "application/json",
    },
    accepts: [
      {
        scheme: "exact",
        network: service.network,
        amount: service.amountAtomic,
        asset: service.asset,
        payTo: service.payTo,
        maxTimeoutSeconds: service.maxTimeoutSeconds,
        extra: {
          name: "USD Coin",
          version: "2",
        },
      },
    ],
  };
}

export function buildReferenceHeader(service) {
  return encodeX402Header(buildReferenceEnvelope(service));
}

export const DEFAULT_POLICY = Object.freeze({
  maxPerCallAtomic: "50000", // $0.0500 USDC
  maxSessionAtomic: "250000", // $0.2500 USDC
  allowedNetworks: [BASE_NETWORK_CAIP],
  allowedRecipients: [], // empty = any valid EVM address
});
