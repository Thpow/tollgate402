import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  BASE_CHAIN_ID,
  BASE_NETWORK_CAIP,
  BASE_USDC_ADDRESS,
  ERC20_TRANSFER_TOPIC,
  buildEip3009TypedData,
  encodeX402Header,
  evaluateBaseUsdcReceipt,
  evaluateSpendPolicy,
  parseX402Challenge,
} from "../lib/x402-core.js";
import {
  REFERENCE_PAY_TO,
  SERVICE_CATALOG,
  buildReferenceEnvelope,
  buildReferenceHeader,
} from "../lib/catalog-data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../tools/x402-lint.mjs");

test("parseX402Challenge validates canonical v2 base64 PAYMENT-REQUIRED headers", () => {
  const svc = SERVICE_CATALOG[0];
  const header = buildReferenceHeader(svc);
  const parsed = parseX402Challenge(header);

  assert.equal(parsed.valid, true);
  assert.equal(parsed.version, 2);
  assert.equal(parsed.sourceFormat, "base64-header");
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.offers.length, 1);
  assert.equal(parsed.offers[0].network, BASE_NETWORK_CAIP);
  assert.equal(parsed.offers[0].isCanonicalBaseUsdc, true);
  assert.equal(parsed.offers[0].amountAtomic, svc.amountAtomic);
  assert.equal(parsed.offers[0].payTo, REFERENCE_PAY_TO);
});

test("parseX402Challenge rejects malformed addresses, zero amounts, and bad versions", () => {
  const bad = {
    x402Version: 99,
    accepts: [
      {
        scheme: "exact",
        network: "eip155:8453",
        amount: "0",
        asset: "not-an-address",
        payTo: "0x123",
        maxTimeoutSeconds: -5,
      },
    ],
  };
  const parsed = parseX402Challenge(JSON.stringify(bad));
  assert.equal(parsed.valid, false);
  assert.ok(parsed.errors.length >= 4);
});

test("evaluateSpendPolicy enforces per-call cap, session cap, and recipient allowlist", () => {
  const items = [
    {
      id: "tech-surface-scan",
      name: "Tech Surface Scan",
      quantity: 2,
      amountAtomic: "25000",
      network: BASE_NETWORK_CAIP,
      payTo: REFERENCE_PAY_TO,
    },
  ];

  // Passes default caps ($0.05/call, $0.25/session)
  const okRes = evaluateSpendPolicy(items, {
    maxPerCallAtomic: "50000",
    maxSessionAtomic: "250000",
    allowedNetworks: [BASE_NETWORK_CAIP],
    allowedRecipients: [],
  }, "0");
  assert.equal(okRes.allowed, true);
  assert.equal(okRes.totalAtomic, "50000");

  // Fails tight per-call cap ($0.02/call)
  const capFail = evaluateSpendPolicy(items, {
    maxPerCallAtomic: "20000",
    maxSessionAtomic: "250000",
    allowedNetworks: [BASE_NETWORK_CAIP],
    allowedRecipients: [],
  }, "0");
  assert.equal(capFail.allowed, false);
  assert.match(capFail.violations[0], /per-call cap/i);

  // Fails session remaining budget
  const sessionFail = evaluateSpendPolicy(items, {
    maxPerCallAtomic: "50000",
    maxSessionAtomic: "60000",
    allowedNetworks: [BASE_NETWORK_CAIP],
    allowedRecipients: [],
  }, "30000");
  assert.equal(sessionFail.allowed, false);
  assert.match(sessionFail.violations[0], /remaining session budget/i);
});

test("buildEip3009TypedData emits canonical Base USDC EIP-712 TransferWithAuthorization", () => {
  const typed = buildEip3009TypedData({
    from: "0x1111111111111111111111111111111111111111",
    payTo: REFERENCE_PAY_TO,
    amountAtomic: "15000",
    validBeforeSeconds: 300,
    nowUnix: 1700000000,
    nonceHex: "0x" + "ab".repeat(32),
  });

  assert.equal(typed.primaryType, "TransferWithAuthorization");
  assert.equal(typed.domain.chainId, BASE_CHAIN_ID);
  assert.equal(typed.domain.verifyingContract, BASE_USDC_ADDRESS);
  assert.equal(typed.domain.name, "USD Coin");
  assert.equal(typed.domain.version, "2");
  assert.equal(typed.message.value, "15000");
  assert.equal(typed.message.to, REFERENCE_PAY_TO);
  assert.equal(typed.message.validBefore, "1700000300");
});

test("evaluateBaseUsdcReceipt verifies matching Transfer log and catches mismatches/reverts", () => {
  const paddedFrom = "0x0000000000000000000000001111111111111111111111111111111111111111";
  const paddedTo = `0x000000000000000000000000${REFERENCE_PAY_TO.slice(2)}`;
  const receipt = {
    status: "0x1",
    blockNumber: "0x100",
    logs: [
      {
        address: BASE_USDC_ADDRESS,
        topics: [ERC20_TRANSFER_TOPIC, paddedFrom, paddedTo],
        data: "0x" + (10000n).toString(16).padStart(64, "0"),
        logIndex: "0x0",
      },
    ],
  };

  const verified = evaluateBaseUsdcReceipt({
    txHash: "0x" + "11".repeat(32),
    receipt,
    latestBlockHex: "0x105",
    chainIdHex: "0x2105",
    expectedPayTo: REFERENCE_PAY_TO,
    minAmountAtomic: "5000",
    minConfirmations: 2,
  });
  assert.equal(verified.paymentVerified, true);
  assert.equal(verified.status, "verified");
  assert.equal(verified.confirmations, 6);
  assert.equal(verified.matchedTransfer.amountAtomic, "10000");

  const underpaid = evaluateBaseUsdcReceipt({
    txHash: "0x" + "11".repeat(32),
    receipt,
    latestBlockHex: "0x105",
    chainIdHex: "0x2105",
    expectedPayTo: REFERENCE_PAY_TO,
    minAmountAtomic: "50000",
    minConfirmations: 1,
  });
  assert.equal(underpaid.paymentVerified, false);
  assert.equal(underpaid.status, "transfer_mismatch");

  const reverted = evaluateBaseUsdcReceipt({
    txHash: "0x" + "11".repeat(32),
    receipt: { ...receipt, status: "0x0" },
    latestBlockHex: "0x105",
    chainIdHex: "0x2105",
  });
  assert.equal(reverted.paymentVerified, false);
  assert.equal(reverted.status, "reverted");
});

test("tools/x402-lint.mjs validates base64 headers from the CLI", () => {
  const header = encodeX402Header(buildReferenceEnvelope(SERVICE_CATALOG[2]));
  const out = execFileSync(process.execPath, [CLI_PATH, "--header", header], {
    encoding: "utf8",
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.offers[0].amountAtomic, SERVICE_CATALOG[2].amountAtomic);
});
