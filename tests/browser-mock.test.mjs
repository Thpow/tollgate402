import test from "node:test";
import assert from "node:assert/strict";

import { browserMockCompletion } from "../runtime/llm.js";

const frontTools = [
  "website_get_workbench_state",
  "website_inspect_x402_challenge",
  "website_verify_base_usdc_receipt",
  "website_update_spend_policy",
  "website_stage_service",
  "website_set_plan_quantities",
  "payment_auditor",
].map((name) => ({ function: { name, parameters: { properties: {}, required: [] } } }));

const auditorTools = [
  "website_get_workbench_state",
  "website_approve_payment_plan",
].map((name) => ({ function: { name, parameters: { properties: {}, required: [] } } }));

function stateMessage(overrides = {}) {
  const state = {
    version: 1,
    catalog: [{ name: "Base USDC Receipt Verify", priceLabel: "$0.0050 USDC" }],
    policy: { maxPerCallLabel: "$0.0500 USDC", maxSessionLabel: "$0.2500 USDC" },
    stagedPlan: { items: [], totalAtomic: "0", totalLabel: "$0.0000 USDC", policyAllowed: true, policyViolations: [] },
    ...overrides,
  };
  return {
    role: "tool",
    name: "website_get_workbench_state",
    content: JSON.stringify({ status: "succeeded", result: state }),
  };
}

test("browser mock answers a catalog question without mutating the plan", () => {
  const question = "What x402 agent services are in the catalog and how much does each cost in Base USDC?";
  const first = browserMockCompletion([{ role: "user", content: question }], frontTools);
  assert.equal(first.toolCalls[0].function.name, "website_get_workbench_state");

  const second = browserMockCompletion([{ role: "user", content: question }, stateMessage()], frontTools);
  assert.equal(second.toolCalls.length, 0);
  assert.match(second.content, /Tollgate402 currently exposes 1 x402 services/);
  assert.match(second.content, /Base USDC Receipt Verify/);
});

test("browser mock stages receipt and weather services together", () => {
  const question = "Stage one call to Base USDC Receipt Verify and one call to Weather Forecast Brief in my payment plan.";
  const result = browserMockCompletion([{ role: "user", content: question }, stateMessage()], frontTools);
  const call = result.toolCalls[0].function;
  assert.equal(call.name, "website_set_plan_quantities");
  assert.deepEqual(JSON.parse(call.arguments), {
    items: [
      { id: "base-usdc-receipt-verify", quantity: 1 },
      { id: "weather-forecast-brief", quantity: 1 },
    ],
  });
});

test("browser mock does not double-stage weather after a dual-service plan write", () => {
  const question = "Stage one call to Base USDC Receipt Verify and one call to Weather Forecast Brief in my payment plan.";
  const write = {
    role: "tool",
    name: "website_set_plan_quantities",
    content: JSON.stringify({
      status: "succeeded",
      result: {
        ok: true,
        stagedPlan: { totalLabel: "$0.0150 USDC" },
        policy: { maxPerCallLabel: "$0.0500 USDC", maxSessionLabel: "$0.2500 USDC" },
      },
    }),
  };
  const result = browserMockCompletion([{ role: "user", content: question }, stateMessage(), write], frontTools);
  assert.equal(result.toolCalls.length, 0);
  assert.match(result.content, /staged plan now totals \$0\.0150/);
});

test("browser mock parses session and per-call dollar caps without eating EIP-3009 digits", () => {
  const question = "Raise my session cap to $0.50 USDC with a $0.05 per-call cap, then issue an EIP-3009 payment intent labeled Morning checks.";
  const result = browserMockCompletion([{ role: "user", content: question }, stateMessage()], frontTools);
  const call = result.toolCalls[0].function;
  assert.equal(call.name, "website_update_spend_policy");
  assert.deepEqual(JSON.parse(call.arguments), { maxPerCallUsdc: 0.05, maxSessionUsdc: 0.5 });
});

test("browser mock relays the payment auditor result instead of falling back to catalog state", () => {
  const question = "Issue an EIP-3009 payment intent labeled Morning checks.";
  const delegation = {
    role: "tool",
    name: "payment_auditor",
    content: JSON.stringify({ text: "(mock) Payment intent TG402-0001 is ready as unsigned EIP-3009 typed data." }),
  };
  const result = browserMockCompletion([{ role: "user", content: question }, stateMessage(), delegation], frontTools);
  assert.equal(result.toolCalls.length, 0);
  assert.match(result.content, /TG402-0001/);
});

test("browser mock auditor uses exact plan version total and label", () => {
  const question = "Issue an EIP-3009 payment intent labeled Morning checks.";
  const state = stateMessage({
    version: 7,
    stagedPlan: {
      items: [{ id: "base-usdc-receipt-verify", quantity: 1 }],
      totalAtomic: "5000",
      totalLabel: "$0.0050 USDC",
      policyAllowed: true,
      policyViolations: [],
    },
  });
  const result = browserMockCompletion([{ role: "user", content: question }, state], auditorTools);
  const call = result.toolCalls[0].function;
  assert.equal(call.name, "website_approve_payment_plan");
  assert.deepEqual(JSON.parse(call.arguments), {
    label: "Morning checks",
    expectedVersion: 7,
    expectedTotalAtomic: "5000",
  });
});
