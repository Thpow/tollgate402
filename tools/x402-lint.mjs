#!/usr/bin/env node
/**
 * x402-lint.mjs — Reusable Open Agentic Web CLI utility for validating:
 *   1. x402 v1/v2 PAYMENT-REQUIRED JSON files or base64 headers
 *   2. Live public HTTP 402 endpoints
 *   3. On-chain Base Mainnet USDC payment receipts (read-only public RPC)
 *
 * Zero dependencies. Requires Node.js 22+.
 * License: MIT
 */

import fs from "node:fs";
import {
  parseX402Challenge,
  probeX402Url,
  verifyBaseUsdcReceipt,
} from "../lib/x402-core.js";

function usage() {
  console.log(`x402-lint — Validate x402 payment challenges and Base USDC receipts

Usage:
  node tools/x402-lint.mjs --file <challenge.json>
  node tools/x402-lint.mjs --header <base64-PAYMENT-REQUIRED>
  node tools/x402-lint.mjs --url <https://endpoint.example/paid>
  node tools/x402-lint.mjs --receipt <0xtxhash> [--pay-to <0xaddr>] [--min-atomic <int>]
`);
}

function getArg(args, flag) {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return null;
  return args[idx + 1];
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    usage();
    process.exit(0);
  }

  const file = getArg(args, "--file");
  const header = getArg(args, "--header");
  const url = getArg(args, "--url");
  const receiptHash = getArg(args, "--receipt");

  if (file) {
    const raw = fs.readFileSync(file, "utf8");
    const result = parseX402Challenge(raw);
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.valid ? 0 : 1);
  }

  if (header) {
    const result = parseX402Challenge(header);
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.valid ? 0 : 1);
  }

  if (url) {
    const result = await probeX402Url(url);
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.ok ? 0 : 1);
  }

  if (receiptHash) {
    const expectedPayTo = getArg(args, "--pay-to");
    const minAmountAtomic = getArg(args, "--min-atomic");
    const result = await verifyBaseUsdcReceipt({
      txHash: receiptHash,
      expectedPayTo,
      minAmountAtomic,
    });
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.paymentVerified ? 0 : 1);
  }

  console.error("Error: specify one of --file, --header, --url, or --receipt.");
  usage();
  process.exit(2);
}

main().catch((err) => {
  console.error(`Fatal error: ${err?.message || String(err)}`);
  process.exit(2);
});
