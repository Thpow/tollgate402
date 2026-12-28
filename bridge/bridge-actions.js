// Cross-site Open Agentic Web action bridge for Tollgate402.
// Other agentic websites load bridge/action-bridge.html in a hidden frame on this origin
// and can call these read-only public actions without accessing any visitor's page state.
import {
  parseX402Challenge,
  verifyBaseUsdcReceipt,
} from "../lib/x402-core.js";
import {
  buildReferenceHeader,
  DEFAULT_POLICY,
  getServiceById,
  SERVICE_CATALOG,
} from "../lib/catalog-data.js";

class BridgeActions {
  // All three shared actions are strictly read-only and return only public catalog/protocol data.
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.getWorkbenchStateAction());
    actions.register(BridgeActions.inspectChallengeAction());
    actions.register(BridgeActions.verifyBaseUsdcReceiptAction());
  }

  static getWorkbenchStateAction() {
    return {
      name: "get_workbench_state",
      description:
        "Read Tollgate402's public x402 service catalog, Base USDC pricing, default spend guardrails, and non-custodial workbench capabilities. Read-only; contains no visitor-specific state.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => ({
        catalog: SERVICE_CATALOG.map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category,
          summary: s.summary,
          endpointPath: s.endpointPath,
          priceLabel: s.priceLabel,
          amountAtomic: s.amountAtomic,
          network: s.network,
          asset: s.asset,
          payTo: s.payTo,
        })),
        defaultPolicy: DEFAULT_POLICY,
        facts: {
          settlementAsset: "Base Mainnet USDC (eip155:8453, 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913)",
          custodyModel: "Non-custodial unsigned EIP-3009 typed data only; no private keys or fund movement.",
        },
      }),
    };
  }

  static inspectChallengeAction() {
    return {
      name: "inspect_x402_challenge",
      description:
        "Decode and validate a raw base64 PAYMENT-REQUIRED header or x402 v1/v2 JSON string, or inspect a catalog service's reference header by serviceId. Read-only.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          challenge: {
            type: "string",
            minLength: 1,
            maxLength: 16000,
            description: "Raw base64 PAYMENT-REQUIRED header or JSON string.",
          },
          serviceId: {
            type: "string",
            enum: SERVICE_CATALOG.map((s) => s.id),
            description: "Optional catalog service id.",
          },
        },
      },
      execute: (args) => {
        if (args.challenge) {
          const r = parseX402Challenge(args.challenge);
          return {
            valid: r.valid,
            version: r.version,
            sourceFormat: r.sourceFormat,
            errors: r.errors,
            warnings: r.warnings,
            resource: r.resource,
            offers: r.offers,
          };
        }
        if (args.serviceId) {
          const svc = getServiceById(args.serviceId);
          if (!svc) return { ok: false, reason: "Unknown serviceId." };
          const r = parseX402Challenge(buildReferenceHeader(svc));
          return {
            valid: r.valid,
            version: r.version,
            sourceFormat: r.sourceFormat,
            errors: r.errors,
            warnings: r.warnings,
            resource: r.resource,
            offers: r.offers,
          };
        }
        return { ok: false, reason: "Provide challenge text or serviceId." };
      },
    };
  }

  static verifyBaseUsdcReceiptAction() {
    return {
      name: "verify_base_usdc_receipt",
      description:
        "Verify a Base Mainnet USDC transaction hash over read-only public JSON-RPC. Returns verification status, confirmations, and parsed USDC Transfer logs.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["txHash"],
        properties: {
          txHash: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description: "0x-prefixed 64-hex-character Base Mainnet transaction hash.",
          },
          expectedPayTo: {
            type: "string",
            maxLength: 44,
            description: "Optional expected recipient EVM address.",
          },
          minAmountAtomic: {
            type: "string",
            maxLength: 24,
            description: "Optional minimum atomic USDC integer string.",
          },
        },
      },
      execute: (args) =>
        verifyBaseUsdcReceipt({
          txHash: args.txHash,
          expectedPayTo: args.expectedPayTo || null,
          minAmountAtomic: args.minAmountAtomic || null,
        }),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
