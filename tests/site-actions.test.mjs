import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { App } from "../app.js";
import { registerActions as registerSiteActions } from "../site-actions.js";
import { registerActions as registerBridgeActions } from "../bridge/bridge-actions.js";
import { AssistantMount } from "../site.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function collectActions(registrar) {
  const map = new Map();
  registrar({
    register(def) {
      map.set(def.name, def);
    },
  });
  return map;
}

test("manifest actions.agentTools match registered site actions", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "agent-manifest.json"), "utf8"));
  const siteActions = collectActions(registerSiteActions);
  const bridgeActions = collectActions(registerBridgeActions);

  assert.deepEqual([...siteActions.keys()].sort(), [...manifest.actions.agentTools].sort());
  assert.equal(siteActions.get("approve_payment_plan").effect, "irreversible");
  assert.equal(siteActions.get("get_workbench_state").effect, "read");

  // Bridge shares only read-only actions with callerOrigins ["*"]
  assert.equal(bridgeActions.size, 3);
  for (const def of bridgeActions.values()) {
    assert.equal(def.effect, "read");
    assert.equal(def.availability, "bridge");
    assert.deepEqual(def.callerOrigins, ["*"]);
  }
});

test("App.page stages services, enforces version + policy checks, and issues EIP-3009 intent", () => {
  App.page.clearPlan();
  App.page.updateSpendPolicy({ maxPerCallUsdc: 0.05, maxSessionUsdc: 0.25 });

  const s1 = App.page.stageService("base-usdc-receipt-verify", 1);
  assert.equal(s1.ok, true);
  const s2 = App.page.stageService("weather-forecast-brief", 2);
  assert.equal(s2.ok, true);

  const state = App.page.getState();
  assert.equal(state.stagedPlan.totalAtomic, "25000"); // 5000 + 2*10000
  assert.equal(state.stagedPlan.policyAllowed, true);

  // Stale version refused by preflight & reviewDetails
  const stale = AssistantMount.reviewDetails("approve_payment_plan", {
    label: "Test plan",
    expectedVersion: state.version - 1,
    expectedTotalAtomic: state.stagedPlan.totalAtomic,
  });
  assert.ok(stale.refusal);
  assert.match(stale.refusal, /Plan changed/i);

  // Valid preflight returns human-readable dialog details
  const details = AssistantMount.reviewDetails("approve_payment_plan", {
    label: "Morning checks",
    expectedVersion: state.version,
    expectedTotalAtomic: state.stagedPlan.totalAtomic,
  });
  assert.equal(details.refusal, undefined);
  assert.equal(details["Plan label"], "Morning checks");
  assert.equal(details["Total"], "$0.0250 USDC");

  // Execute approval
  const receipt = App.page.approvePaymentPlan({
    label: "Morning checks",
    expectedVersion: state.version,
    expectedTotalAtomic: state.stagedPlan.totalAtomic,
  });
  assert.equal(receipt.ok, true);
  assert.match(receipt.intentId, /^TG402-\d{4}$/);
  assert.equal(receipt.authorizationCount, 2);

  // Plan is now cleared and budget spent increased
  const after = App.page.getState();
  assert.equal(after.stagedPlan.items.length, 0);
  assert.equal(after.budget.spentAtomic, "25000");
});

test("bridge read action returns public catalog without visitor-specific cart", () => {
  const bridgeActions = collectActions(registerBridgeActions);
  const state = bridgeActions.get("get_workbench_state").execute();
  assert.ok(Array.isArray(state.catalog) && state.catalog.length === 5);
  assert.equal(state.stagedPlan, undefined);
});
