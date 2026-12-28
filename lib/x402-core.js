/**
 * Tollgate402 — x402-core.js
 * Zero-dependency ES module for HTTP 402 (x402 v1/v2) challenge validation,
 * Base USDC spend-policy enforcement, EIP-3009 TransferWithAuthorization
 * typed-data construction, and read-only on-chain Base USDC receipt verification.
 *
 * Works identically in modern browsers and Node.js 22+.
 * License: MIT
 */

export const BASE_CHAIN_ID = 8453;
export const BASE_SEPOLIA_CHAIN_ID = 84532;
export const BASE_NETWORK_CAIP = "eip155:8453";
export const BASE_SEPOLIA_NETWORK_CAIP = "eip155:84532";

export const BASE_USDC_ADDRESS = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
export const BASE_SEPOLIA_USDC_ADDRESS = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";

export const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export const BASE_PUBLIC_RPCS = Object.freeze([
  "https://mainnet.base.org",
  "https://base.publicnode.com",
]);

export const SUPPORTED_NETWORKS = Object.freeze({
  "eip155:8453": {
    caip2: "eip155:8453",
    alias: "base",
    label: "Base Mainnet",
    chainId: BASE_CHAIN_ID,
    usdc: BASE_USDC_ADDRESS,
    assetName: "USD Coin",
    assetVersion: "2",
  },
  base: {
    caip2: "eip155:8453",
    alias: "base",
    label: "Base Mainnet",
    chainId: BASE_CHAIN_ID,
    usdc: BASE_USDC_ADDRESS,
    assetName: "USD Coin",
    assetVersion: "2",
  },
  "eip155:84532": {
    caip2: "eip155:84532",
    alias: "base-sepolia",
    label: "Base Sepolia",
    chainId: BASE_SEPOLIA_CHAIN_ID,
    usdc: BASE_SEPOLIA_USDC_ADDRESS,
    assetName: "USDC",
    assetVersion: "2",
  },
  "base-sepolia": {
    caip2: "eip155:84532",
    alias: "base-sepolia",
    label: "Base Sepolia",
    chainId: BASE_SEPOLIA_CHAIN_ID,
    usdc: BASE_SEPOLIA_USDC_ADDRESS,
    assetName: "USDC",
    assetVersion: "2",
  },
});

export function isEvmAddress(value) {
  return typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value.trim());
}

export function isTxHash(value) {
  return typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value.trim());
}

export function normalizeAddress(value) {
  if (!isEvmAddress(value)) return null;
  return value.trim().toLowerCase();
}

export function isAtomicString(value) {
  return typeof value === "string" && /^\d+$/.test(value.trim());
}

export function atomicToUsdcNumber(atomic) {
  const n = typeof atomic === "bigint" ? atomic : BigInt(String(atomic || "0"));
  return Number(n) / 1e6;
}

export function formatUsdc(atomic, decimals = 4) {
  const n = typeof atomic === "bigint" ? atomic : BigInt(String(atomic || "0"));
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / 1000000n;
  const frac = (abs % 1000000n).toString().padStart(6, "0");
  const trimmed = decimals >= 6 ? frac : frac.slice(0, decimals);
  return `${neg ? "-" : ""}$${whole.toString()}.${trimmed} USDC`;
}

export function usdcToAtomicString(usdcAmount) {
  const num = Number(usdcAmount);
  if (!Number.isFinite(num) || num < 0) return null;
  return String(Math.round(num * 1e6));
}

export function decodeBase64Utf8(input) {
  const cleaned = String(input || "").trim();
  if (!cleaned) throw new Error("Empty base64 input.");
  if (typeof Buffer !== "undefined") {
    return Buffer.from(cleaned, "base64").toString("utf8");
  }
  const binary = atob(cleaned);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeBase64Utf8(text) {
  const str = String(text ?? "");
  if (typeof Buffer !== "undefined") {
    return Buffer.from(str, "utf8").toString("base64");
  }
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function encodeX402Header(envelope) {
  return encodeBase64Utf8(JSON.stringify(envelope));
}

export function resolveNetworkInfo(network) {
  if (typeof network !== "string") return null;
  return SUPPORTED_NETWORKS[network.trim().toLowerCase()] || null;
}

/**
 * Parse and validate an x402 v1 or v2 PAYMENT-REQUIRED challenge from:
 * - a plain JS object
 * - a JSON string
 * - a base64-encoded PAYMENT-REQUIRED header value
 */
export function parseX402Challenge(rawInput) {
  const errors = [];
  const warnings = [];
  let envelope = null;
  let sourceFormat = "object";

  if (rawInput && typeof rawInput === "object" && !Array.isArray(rawInput)) {
    envelope = rawInput;
  } else if (typeof rawInput === "string") {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return {
        valid: false,
        version: null,
        sourceFormat: "empty",
        errors: ["Input is empty. Provide a JSON challenge or base64 PAYMENT-REQUIRED header."],
        warnings: [],
        resource: null,
        offers: [],
      };
    }
    if (trimmed.startsWith("{")) {
      sourceFormat = "json";
      try {
        envelope = JSON.parse(trimmed);
      } catch (err) {
        return {
          valid: false,
          version: null,
          sourceFormat,
          errors: [`Invalid JSON: ${err.message}`],
          warnings: [],
          resource: null,
          offers: [],
        };
      }
    } else {
      sourceFormat = "base64-header";
      try {
        const decoded = decodeBase64Utf8(trimmed);
        envelope = JSON.parse(decoded);
      } catch (err) {
        return {
          valid: false,
          version: null,
          sourceFormat,
          errors: [`Could not decode base64 PAYMENT-REQUIRED header as JSON: ${err.message}`],
          warnings: [],
          resource: null,
          offers: [],
        };
      }
    }
  } else {
    return {
      valid: false,
      version: null,
      sourceFormat: "invalid",
      errors: ["Unsupported challenge input type."],
      warnings: [],
      resource: null,
      offers: [],
    };
  }

  const version = Number(envelope.x402Version);
  if (version !== 1 && version !== 2) {
    errors.push(`x402Version must be 1 or 2 (got ${JSON.stringify(envelope.x402Version)}).`);
  }

  let resource = null;
  if (envelope.resource && typeof envelope.resource === "object") {
    resource = {
      url: typeof envelope.resource.url === "string" ? envelope.resource.url : "",
      description: typeof envelope.resource.description === "string" ? envelope.resource.description : "",
      mimeType: typeof envelope.resource.mimeType === "string" ? envelope.resource.mimeType : "application/json",
    };
    if (!resource.url) {
      warnings.push("Top-level resource.url is missing.");
    }
  } else if (version === 2) {
    warnings.push("x402 v2 envelopes should include a top-level resource object with url and description.");
  }

  if (!Array.isArray(envelope.accepts) || envelope.accepts.length === 0) {
    errors.push("accepts must be a non-empty array of payment requirements.");
    return {
      valid: false,
      version: Number.isFinite(version) ? version : null,
      sourceFormat,
      errors,
      warnings,
      resource,
      offers: [],
    };
  }

  const offers = [];
  envelope.accepts.forEach((entry, index) => {
    const prefix = `accepts[${index}]`;
    if (!entry || typeof entry !== "object") {
      errors.push(`${prefix} must be an object.`);
      return;
    }

    const scheme = typeof entry.scheme === "string" ? entry.scheme.trim() : "";
    if (!scheme) {
      errors.push(`${prefix}.scheme is required.`);
    } else if (scheme !== "exact") {
      warnings.push(`${prefix}.scheme is "${scheme}" (standard USDC micropayments use "exact").`);
    }

    const rawNetwork = typeof entry.network === "string" ? entry.network.trim() : "";
    const netInfo = resolveNetworkInfo(rawNetwork);
    if (!rawNetwork) {
      errors.push(`${prefix}.network is required.`);
    } else if (!netInfo) {
      warnings.push(`${prefix}.network "${rawNetwork}" is outside built-in Base networks (eip155:8453 / eip155:84532).`);
    }

    const rawAmount = entry.amount ?? entry.maxAmountRequired;
    const amountStr = rawAmount !== undefined && rawAmount !== null ? String(rawAmount).trim() : "";
    if (!isAtomicString(amountStr)) {
      errors.push(`${prefix}.amount (or maxAmountRequired) must be a non-negative integer string in atomic units.`);
    } else if (BigInt(amountStr) <= 0n) {
      errors.push(`${prefix}.amount must be greater than 0.`);
    }

    const payTo = normalizeAddress(entry.payTo);
    if (!payTo) {
      errors.push(`${prefix}.payTo must be a valid 0x-prefixed 20-byte EVM address.`);
    }

    const asset = normalizeAddress(entry.asset);
    if (!asset) {
      errors.push(`${prefix}.asset must be a valid 0x-prefixed ERC-20 token contract address.`);
    } else if (netInfo && asset !== netInfo.usdc) {
      warnings.push(`${prefix}.asset (${asset}) is not the canonical ${netInfo.label} USDC contract (${netInfo.usdc}).`);
    }

    const maxTimeoutSeconds = Number(entry.maxTimeoutSeconds ?? 60);
    if (!Number.isFinite(maxTimeoutSeconds) || maxTimeoutSeconds <= 0) {
      errors.push(`${prefix}.maxTimeoutSeconds must be a positive number.`);
    } else if (maxTimeoutSeconds > 3600) {
      warnings.push(`${prefix}.maxTimeoutSeconds (${maxTimeoutSeconds}s) is unusually long (>1 hour).`);
    }

    const extra = entry.extra && typeof entry.extra === "object" ? entry.extra : {};
    if (netInfo && extra.name && extra.name !== netInfo.assetName) {
      warnings.push(`${prefix}.extra.name is "${extra.name}" (expected "${netInfo.assetName}" for EIP-712 domain).`);
    }

    offers.push({
      index,
      scheme,
      network: netInfo ? netInfo.caip2 : rawNetwork,
      networkLabel: netInfo ? netInfo.label : rawNetwork || "Unknown",
      chainId: netInfo ? netInfo.chainId : null,
      asset,
      isCanonicalBaseUsdc: Boolean(netInfo && asset === netInfo.usdc),
      payTo,
      amountAtomic: isAtomicString(amountStr) ? amountStr : "0",
      amountUsdcFormatted: isAtomicString(amountStr) ? formatUsdc(amountStr, 4) : "invalid",
      maxTimeoutSeconds: Number.isFinite(maxTimeoutSeconds) ? maxTimeoutSeconds : 60,
      resourceUrl: typeof entry.resource === "string" ? entry.resource : resource?.url || "",
      description: typeof entry.description === "string" ? entry.description : resource?.description || "",
      extra,
    });
  });

  return {
    valid: errors.length === 0,
    version: Number.isFinite(version) ? version : null,
    sourceFormat,
    errors,
    warnings,
    resource,
    offers,
    rawEnvelope: envelope,
  };
}

/**
 * Probe a live public HTTPS URL for an HTTP 402 Payment Required challenge.
 * Read-only: never sends payment credentials or signs anything.
 */
export async function probeX402Url(urlString, fetchImpl = globalThis.fetch, timeoutMs = 10000) {
  let parsedUrl;
  try {
    parsedUrl = new URL(String(urlString || "").trim());
  } catch {
    return {
      ok: false,
      status: null,
      reason: "Invalid URL. Provide an http:// or https:// endpoint URL.",
      challenge: null,
    };
  }
  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    return {
      ok: false,
      status: null,
      reason: "Only http:// and https:// URLs are supported.",
      challenge: null,
    };
  }
  if (typeof fetchImpl !== "function") {
    return {
      ok: false,
      status: null,
      reason: "Fetch API is unavailable in this runtime.",
      challenge: null,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(parsedUrl.href, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    const headerVal =
      response.headers.get("payment-required") ||
      response.headers.get("x-payment-required") ||
      "";
    const bodyText = await response.text();

    if (response.status !== 402) {
      return {
        ok: false,
        status: response.status,
        reason: `Endpoint returned HTTP ${response.status} instead of HTTP 402 Payment Required.`,
        challenge: null,
        headerPresent: Boolean(headerVal),
      };
    }

    const source = headerVal || bodyText;
    const challenge = parseX402Challenge(source);
    return {
      ok: challenge.valid,
      status: 402,
      reason: challenge.valid
        ? "Valid HTTP 402 x402 payment challenge received."
        : challenge.errors[0] || "HTTP 402 returned, but payload failed x402 validation.",
      headerPresent: Boolean(headerVal),
      challenge,
    };
  } catch (err) {
    const msg = err?.name === "AbortError"
      ? `Request timed out after ${timeoutMs}ms.`
      : `Could not reach endpoint (${err?.message || String(err)}). In a browser, the target server must allow CORS.`;
    return {
      ok: false,
      status: null,
      reason: msg,
      challenge: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Evaluate a list of staged payment items against a visitor's spend policy.
 */
export function evaluateSpendPolicy(items, policy, spentAtomic = "0") {
  const violations = [];
  const maxPerCall = BigInt(String(policy?.maxPerCallAtomic ?? "50000")); // default $0.05
  const maxSession = BigInt(String(policy?.maxSessionAtomic ?? "250000")); // default $0.25
  const alreadySpent = BigInt(String(spentAtomic || "0"));
  const allowedNetworks = Array.isArray(policy?.allowedNetworks) && policy.allowedNetworks.length > 0
    ? new Set(policy.allowedNetworks.map((n) => String(n).toLowerCase()))
    : new Set([BASE_NETWORK_CAIP]);
  const allowlist = Array.isArray(policy?.allowedRecipients) && policy.allowedRecipients.length > 0
    ? new Set(policy.allowedRecipients.map((a) => normalizeAddress(a)).filter(Boolean))
    : null;

  let totalAtomic = 0n;

  for (const item of items || []) {
    const qty = Number(item.quantity || 1);
    const unit = BigInt(String(item.amountAtomic || "0"));
    const lineTotal = unit * BigInt(qty);
    totalAtomic += lineTotal;

    if (unit > maxPerCall) {
      violations.push(
        `${item.name || item.id}: unit price ${formatUsdc(unit)} exceeds per-call cap ${formatUsdc(maxPerCall)}.`
      );
    }
    const net = String(item.network || "").toLowerCase();
    if (!allowedNetworks.has(net)) {
      violations.push(
        `${item.name || item.id}: network "${item.network}" is not in allowed networks.`
      );
    }
    const payTo = normalizeAddress(item.payTo);
    if (!payTo) {
      violations.push(`${item.name || item.id}: invalid payTo address.`);
    } else if (allowlist && !allowlist.has(payTo)) {
      violations.push(`${item.name || item.id}: recipient ${payTo} is not in the active allowlist.`);
    }
  }

  const remainingBefore = maxSession > alreadySpent ? maxSession - alreadySpent : 0n;
  if (totalAtomic > remainingBefore) {
    violations.push(
      `Plan total ${formatUsdc(totalAtomic)} exceeds remaining session budget ${formatUsdc(remainingBefore)} (cap ${formatUsdc(maxSession)}).`
    );
  }

  const remainingAfter = remainingBefore > totalAtomic ? remainingBefore - totalAtomic : 0n;

  return {
    allowed: violations.length === 0,
    totalAtomic: totalAtomic.toString(),
    totalUsdc: formatUsdc(totalAtomic, 4),
    remainingBeforeAtomic: remainingBefore.toString(),
    remainingBeforeUsdc: formatUsdc(remainingBefore, 4),
    remainingAfterAtomic: remainingAfter.toString(),
    remainingAfterUsdc: formatUsdc(remainingAfter, 4),
    violations,
  };
}

/**
 * Generate a 32-byte hex nonce (0x + 64 hex chars) using Web Crypto when available.
 */
export function generateNonceHex() {
  const bytes = new Uint8Array(32);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Construct an unsigned EIP-3009 TransferWithAuthorization EIP-712 typed-data payload
 * for Base USDC, ready for a browser wallet (e.g. eth_signTypedData_v4) or local signer.
 * Never handles private keys or executes a transaction.
 */
export function buildEip3009TypedData({
  from,
  payTo,
  amountAtomic,
  validBeforeSeconds = 300,
  nowUnix = Math.floor(Date.now() / 1000),
  nonceHex = generateNonceHex(),
  network = BASE_NETWORK_CAIP,
}) {
  const netInfo = resolveNetworkInfo(network) || SUPPORTED_NETWORKS[BASE_NETWORK_CAIP];
  const normalizedFrom = normalizeAddress(from) || "0x0000000000000000000000000000000000000000";
  const normalizedTo = normalizeAddress(payTo);
  if (!normalizedTo) {
    throw new Error("Invalid payTo EVM address.");
  }
  if (!isAtomicString(String(amountAtomic))) {
    throw new Error("amountAtomic must be an integer string in atomic USDC units.");
  }

  const validAfter = String(Math.max(0, nowUnix - 30));
  const validBefore = String(nowUnix + Math.max(30, Number(validBeforeSeconds || 300)));

  return {
    domain: {
      name: netInfo.assetName,
      version: netInfo.assetVersion,
      chainId: netInfo.chainId,
      verifyingContract: netInfo.usdc,
    },
    types: {
      TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    primaryType: "TransferWithAuthorization",
    message: {
      from: normalizedFrom,
      to: normalizedTo,
      value: String(amountAtomic),
      validAfter,
      validBefore,
      nonce: nonceHex,
    },
  };
}

function hexToInt(value) {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) return null;
  const n = Number.parseInt(value, 16);
  return Number.isSafeInteger(n) ? n : null;
}

function hexToBigInt(value) {
  try {
    return BigInt(value || "0x0");
  } catch {
    return 0n;
  }
}

function topicToAddress(topic) {
  if (typeof topic !== "string" || topic.length !== 66) return null;
  return normalizeAddress(`0x${topic.slice(26)}`);
}

/**
 * Parse Base USDC ERC-20 Transfer events from an Ethereum JSON-RPC transaction receipt.
 */
export function parseBaseUsdcTransfers(receipt) {
  const transfers = [];
  for (const log of receipt?.logs || []) {
    const addr = normalizeAddress(log?.address);
    if (addr !== BASE_USDC_ADDRESS) continue;
    const topics = Array.isArray(log.topics) ? log.topics : [];
    if ((topics[0] || "").toLowerCase() !== ERC20_TRANSFER_TOPIC) continue;
    const amount = hexToBigInt(log.data || "0x0");
    transfers.push({
      token: BASE_USDC_ADDRESS,
      symbol: "USDC",
      from: topicToAddress(topics[1]),
      to: topicToAddress(topics[2]),
      amountAtomic: amount.toString(),
      amountUsdcFormatted: formatUsdc(amount, 6),
      logIndex: hexToInt(log.logIndex),
    });
  }
  return transfers;
}

/**
 * Evaluate a raw JSON-RPC receipt + blockNumber against payment expectations.
 * Pure function so it can be unit-tested deterministically without network access.
 */
export function evaluateBaseUsdcReceipt({
  txHash,
  receipt,
  latestBlockHex,
  chainIdHex,
  expectedPayTo = null,
  minAmountAtomic = null,
  minConfirmations = 1,
}) {
  const chainId = hexToInt(chainIdHex);
  const latestBlock = hexToInt(latestBlockHex);

  if (!receipt) {
    return {
      ok: true,
      paymentVerified: false,
      status: "not_found",
      reason: "Transaction receipt not found on Base Mainnet (pending or nonexistent hash).",
      txHash,
      chainId,
      confirmations: 0,
      transfers: [],
      matchedTransfer: null,
    };
  }

  const receiptStatus = hexToInt(receipt.status);
  const blockNumber = hexToInt(receipt.blockNumber);
  const confirmations =
    latestBlock !== null && blockNumber !== null && latestBlock >= blockNumber
      ? latestBlock - blockNumber + 1
      : 0;
  const transfers = parseBaseUsdcTransfers(receipt);

  if (chainId !== null && chainId !== BASE_CHAIN_ID) {
    return {
      ok: true,
      paymentVerified: false,
      status: "wrong_chain",
      reason: `RPC returned chainId ${chainId}, expected Base Mainnet (${BASE_CHAIN_ID}).`,
      txHash,
      chainId,
      blockNumber,
      confirmations,
      transfers,
      matchedTransfer: null,
    };
  }

  if (receiptStatus !== 1) {
    return {
      ok: true,
      paymentVerified: false,
      status: "reverted",
      reason: "Transaction execution reverted on-chain (status != 0x1).",
      txHash,
      chainId,
      blockNumber,
      confirmations,
      transfers,
      matchedTransfer: null,
    };
  }

  if (confirmations < minConfirmations) {
    return {
      ok: true,
      paymentVerified: false,
      status: "insufficient_confirmations",
      reason: `Transaction has ${confirmations} confirmation(s), below required minimum ${minConfirmations}.`,
      txHash,
      chainId,
      blockNumber,
      confirmations,
      transfers,
      matchedTransfer: null,
    };
  }

  const normTo = expectedPayTo ? normalizeAddress(expectedPayTo) : null;
  const minAmt = minAmountAtomic !== null && minAmountAtomic !== undefined && String(minAmountAtomic) !== ""
    ? BigInt(String(minAmountAtomic))
    : null;

  const matched = transfers.find((t) => {
    if (normTo && t.to !== normTo) return false;
    if (minAmt !== null && BigInt(t.amountAtomic) < minAmt) return false;
    return true;
  }) || null;

  if (!matched) {
    const reason = transfers.length === 0
      ? "Transaction succeeded, but emitted no Base USDC Transfer events."
      : "Base USDC Transfer(s) found, but none matched the expected payTo recipient and minimum amount.";
    return {
      ok: true,
      paymentVerified: false,
      status: "transfer_mismatch",
      reason,
      txHash,
      chainId,
      blockNumber,
      confirmations,
      transfers,
      matchedTransfer: null,
    };
  }

  return {
    ok: true,
    paymentVerified: true,
    status: "verified",
    reason: `Verified ${matched.amountUsdcFormatted} Base USDC transfer to ${matched.to} with ${confirmations} confirmation(s).`,
    txHash,
    chainId: chainId ?? BASE_CHAIN_ID,
    blockNumber,
    confirmations,
    transfers,
    matchedTransfer: matched,
  };
}

/**
 * Verify a Base Mainnet USDC transaction receipt using read-only public JSON-RPC.
 * No API keys, no wallet access, no spending.
 */
export async function verifyBaseUsdcReceipt({
  txHash,
  expectedPayTo = null,
  minAmountAtomic = null,
  minConfirmations = 1,
  fetchImpl = globalThis.fetch,
  rpcUrls = BASE_PUBLIC_RPCS,
  timeoutMs = 10000,
}) {
  const cleanedHash = String(txHash || "").trim();
  if (!isTxHash(cleanedHash)) {
    return {
      ok: false,
      paymentVerified: false,
      status: "invalid_input",
      reason: "Transaction hash must be a 0x-prefixed 64-hex-character Base transaction hash.",
      txHash: cleanedHash,
      transfers: [],
      matchedTransfer: null,
    };
  }
  if (expectedPayTo && !isEvmAddress(expectedPayTo)) {
    return {
      ok: false,
      paymentVerified: false,
      status: "invalid_input",
      reason: "expectedPayTo must be a valid 0x-prefixed 20-byte EVM address.",
      txHash: cleanedHash,
      transfers: [],
      matchedTransfer: null,
    };
  }
  if (minAmountAtomic !== null && minAmountAtomic !== undefined && String(minAmountAtomic).trim() !== "") {
    if (!isAtomicString(String(minAmountAtomic))) {
      return {
        ok: false,
        paymentVerified: false,
        status: "invalid_input",
        reason: "minAmountAtomic must be a non-negative integer string (USDC 6-decimal atomic units).",
        txHash: cleanedHash,
        transfers: [],
        matchedTransfer: null,
      };
    }
  }
  if (typeof fetchImpl !== "function") {
    return {
      ok: false,
      paymentVerified: false,
      status: "rpc_unavailable",
      reason: "Fetch API is unavailable in this runtime.",
      txHash: cleanedHash,
      transfers: [],
      matchedTransfer: null,
    };
  }

  const batchBody = JSON.stringify([
    { jsonrpc: "2.0", id: 1, method: "eth_getTransactionReceipt", params: [cleanedHash] },
    { jsonrpc: "2.0", id: 2, method: "eth_blockNumber", params: [] },
    { jsonrpc: "2.0", id: 3, method: "eth_chainId", params: [] },
  ]);

  const errors = [];
  for (const endpoint of rpcUrls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: batchBody,
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const rows = await res.json();
      if (!Array.isArray(rows)) {
        throw new Error("Non-batch JSON-RPC response");
      }
      const byId = new Map(rows.map((r) => [r.id, r]));
      const receiptRow = byId.get(1);
      const blockRow = byId.get(2);
      const chainRow = byId.get(3);
      if (receiptRow?.error || blockRow?.error || chainRow?.error) {
        const msg = [receiptRow?.error?.message, blockRow?.error?.message, chainRow?.error?.message]
          .filter(Boolean)
          .join("; ");
        throw new Error(msg || "JSON-RPC error");
      }
      return {
        ...evaluateBaseUsdcReceipt({
          txHash: cleanedHash,
          receipt: receiptRow?.result ?? null,
          latestBlockHex: blockRow?.result ?? null,
          chainIdHex: chainRow?.result ?? null,
          expectedPayTo,
          minAmountAtomic,
          minConfirmations: Number(minConfirmations ?? 1),
        }),
        rpcEndpoint: endpoint,
      };
    } catch (err) {
      errors.push(`${endpoint}: ${err?.message || String(err)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    paymentVerified: false,
    status: "rpc_unavailable",
    reason: `Public Base JSON-RPC unavailable (${errors.join(" | ")}).`,
    txHash: cleanedHash,
    transfers: [],
    matchedTransfer: null,
  };
}
