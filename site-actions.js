// Registers Tollgate402's website operations with the Open Agentic Web browser runtime.
// agent-manifest.json loads this module through "actions.module".
// Only names in "actions.agentTools" become website_<name> model tools.
import { App } from "./app.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getWorkbenchStateAction());
    actions.register(SiteActions.inspectChallengeAction());
    actions.register(SiteActions.verifyBaseUsdcReceiptAction());
    actions.register(SiteActions.updateSpendPolicyAction());
    actions.register(SiteActions.stageServiceAction());
    actions.register(SiteActions.setPlanQuantitiesAction());
    actions.register(SiteActions.approvePaymentPlanAction());
  }

  static getWorkbenchStateAction() {
    return {
      name: "get_workbench_state",
      description:
        "Read the x402 service catalog, active USDC spend caps, staged payment plan with its current version and totalAtomic, budget remaining, latest inspection/receipt check, and workbench facts. Call before answering about prices, caps, or the staged plan, and again in each turn that needs the latest version.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => App.page.getState(),
    };
  }

  static inspectChallengeAction() {
    return {
      name: "inspect_x402_challenge",
      description:
        "Decode and validate a raw base64 PAYMENT-REQUIRED header or x402 v1/v2 JSON challenge string, or inspect a catalog service's reference header by passing its serviceId. Read-only; never sends payments.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          challenge: {
            type: "string",
            minLength: 1,
            maxLength: 16000,
            description: "Raw base64 PAYMENT-REQUIRED header or JSON string to validate.",
          },
          serviceId: {
            type: "string",
            enum: App.page.catalogIds(),
            description: "Optional catalog service id to inspect its canonical x402 v2 header.",
          },
        },
      },
      execute: (args) => {
        if (args.challenge) {
          return App.page.inspectChallenge(args.challenge);
        }
        if (args.serviceId) {
          return App.page.loadSampleChallenge(args.serviceId);
        }
        return { ok: false, reason: "Provide either challenge text or a catalog serviceId." };
      },
    };
  }

  static verifyBaseUsdcReceiptAction() {
    return {
      name: "verify_base_usdc_receipt",
      description:
        "Verify a Base Mainnet USDC ERC-20 transaction hash via read-only public Base JSON-RPC. Optionally checks expectedPayTo and minAmountAtomic (6-decimal integer string). Never uses keys or wallets.",
      effect: "read",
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
            description: "Optional 0x-prefixed expected recipient EVM address.",
          },
          minAmountAtomic: {
            type: "string",
            maxLength: 24,
            description: "Optional minimum USDC atomic integer string (e.g. '5000' for $0.0050).",
          },
          minConfirmations: {
            type: "integer",
            minimum: 0,
            maximum: 5000,
            description: "Optional minimum block confirmations (default 1).",
          },
        },
      },
      execute: (args) => App.page.verifyReceipt(args),
    };
  }

  static updateSpendPolicyAction() {
    return {
      name: "update_spend_policy",
      description:
        "Update the visitor's per-call and session USDC spend caps on the page. Call only when the visitor asks to change their guardrails. Returns the updated policy and new plan version.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["maxPerCallUsdc", "maxSessionUsdc"],
        properties: {
          maxPerCallUsdc: {
            type: "number",
            minimum: 0.001,
            maximum: 10,
            description: "Maximum USDC allowed per single service call (e.g. 0.05).",
          },
          maxSessionUsdc: {
            type: "number",
            minimum: 0.005,
            maximum: 100,
            description: "Maximum total USDC allowed for the session (e.g. 0.25).",
          },
        },
      },
      execute: (args) => App.page.updateSpendPolicy(args),
    };
  }

  static stageServiceAction() {
    return {
      name: "stage_service",
      description:
        "Add a catalog x402 service to the visible staged payment plan. Call only when the visitor asks to stage or quote a service. Returns the updated staged plan and new version. Does not issue a payment intent.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["serviceId", "quantity"],
        properties: {
          serviceId: {
            type: "string",
            enum: App.page.catalogIds(),
            description: "Service id from website_get_workbench_state.",
          },
          quantity: {
            type: "integer",
            minimum: 1,
            maximum: 20,
            description: "Number of calls to stage.",
          },
        },
      },
      execute: (args) => App.page.stageService(args.serviceId, args.quantity),
    };
  }

  static setPlanQuantitiesAction() {
    return {
      name: "set_plan_quantities",
      description:
        "Set exact quantities for staged services in the payment plan (use quantity 0 to remove an item). Call only when the visitor asks to adjust or remove staged items. Returns updated staged plan and new version.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["items"],
        properties: {
          items: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            description: "List of {id, quantity} pairs.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "quantity"],
              properties: {
                id: {
                  type: "string",
                  enum: App.page.catalogIds(),
                  description: "Catalog service id.",
                },
                quantity: {
                  type: "integer",
                  minimum: 0,
                  maximum: 50,
                  description: "Exact quantity (0 removes the service).",
                },
              },
            },
          },
        },
      },
      execute: (args) => App.page.setPlanQuantities(args.items),
    };
  }

  static approvePaymentPlanAction() {
    return {
      name: "approve_payment_plan",
      description:
        "Issue an unsigned EIP-3009 TransferWithAuthorization payment intent for the currently staged plan and reserve its budget against the session cap. First call website_get_workbench_state in the same turn to obtain the current version and stagedPlan.totalAtomic. The browser opens a confirmation dialog for the visitor before running. Refuses stale version, mismatched total, or policy violations.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["label", "expectedVersion", "expectedTotalAtomic"],
        properties: {
          label: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description: "Short human-readable memo/label for this payment plan.",
          },
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "Latest version integer from website_get_workbench_state or the last plan write in this turn.",
          },
          expectedTotalAtomic: {
            type: "string",
            minLength: 1,
            maxLength: 24,
            description: "Exact stagedPlan.totalAtomic string from website_get_workbench_state.",
          },
        },
      },
      execute: (args) => {
        const payerEl = typeof document !== "undefined" ? document.querySelector("#payer-address") : null;
        const payerAddress = payerEl ? payerEl.value.trim() : "";
        return App.page.approvePaymentPlan({
          label: args.label,
          expectedVersion: args.expectedVersion,
          expectedTotalAtomic: args.expectedTotalAtomic,
          payerAddress,
        });
      },
    };
  }
}

export const registerActions = SiteActions.registerActions;
