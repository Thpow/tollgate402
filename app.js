/**
 * Tollgate402 — app.js
 * Exports App.page as the single source of truth shared by the page UI,
 * site-actions.js, and site.js (confirmation dialog preflight).
 * License: MIT
 */

import {
  BASE_NETWORK_CAIP,
  buildEip3009TypedData,
  evaluateSpendPolicy,
  formatUsdc,
  isEvmAddress,
  normalizeAddress,
  parseX402Challenge,
  probeX402Url,
  usdcToAtomicString,
  verifyBaseUsdcReceipt,
} from "./lib/x402-core.js";
import {
  buildReferenceEnvelope,
  buildReferenceHeader,
  DEFAULT_POLICY,
  getServiceById,
  SERVICE_CATALOG,
} from "./lib/catalog-data.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

class TollgatePage {
  constructor() {
    this.version = 0;
    this.policy = {
      maxPerCallAtomic: DEFAULT_POLICY.maxPerCallAtomic,
      maxSessionAtomic: DEFAULT_POLICY.maxSessionAtomic,
      allowedNetworks: [...DEFAULT_POLICY.allowedNetworks],
      allowedRecipients: [...DEFAULT_POLICY.allowedRecipients],
    };
    this.staged = new Map(); // serviceId -> quantity
    this.approvedIntents = [];
    this.spentAtomic = 0n;
    this.intentSeq = 0;
    this.latestInspection = null;
    this.latestReceiptCheck = null;
  }

  catalogIds() {
    return SERVICE_CATALOG.map((s) => s.id);
  }

  _stagedItems() {
    const items = [];
    for (const [id, quantity] of this.staged.entries()) {
      const svc = getServiceById(id);
      if (!svc || quantity <= 0) continue;
      const lineAtomic = (BigInt(svc.amountAtomic) * BigInt(quantity)).toString();
      items.push({
        id: svc.id,
        name: svc.name,
        quantity,
        unitAtomic: svc.amountAtomic,
        unitPriceLabel: svc.priceLabel,
        amountAtomic: svc.amountAtomic,
        lineTotalAtomic: lineAtomic,
        lineTotalLabel: formatUsdc(lineAtomic, 4),
        network: svc.network,
        asset: svc.asset,
        payTo: svc.payTo,
        endpointPath: svc.endpointPath,
      });
    }
    return items;
  }

  _readPageFacts() {
    const readText = (sel, fallback) => {
      if (typeof document === "undefined") return fallback;
      const el = document.querySelector(sel);
      return el ? el.textContent.trim() : fallback;
    };
    return {
      overview: readText("#site-overview", "Browser-native Open Agentic x402 Commerce & Receipt Workbench."),
      settlementAsset: readText("#fact-asset", "Base Mainnet USDC (eip155:8453)"),
      custodyModel: readText("#fact-custody", "Non-custodial unsigned EIP-712 typed data only."),
      crossSiteBridge: readText("#fact-bridge", "Read-only catalog, 402 validator, and Base receipt verifier shared via bridge."),
      reusableLibrary: readText("#fact-library", "lib/x402-core.js + tools/x402-lint.mjs"),
    };
  }

  getState() {
    const items = this._stagedItems();
    const evaluation = evaluateSpendPolicy(items, this.policy, this.spentAtomic.toString());
    return {
      version: this.version,
      catalog: SERVICE_CATALOG.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        summary: s.summary,
        endpointPath: s.endpointPath,
        method: s.method,
        queryExample: s.queryExample,
        amountAtomic: s.amountAtomic,
        priceLabel: s.priceLabel,
        network: s.network,
        asset: s.asset,
        payTo: s.payTo,
        maxTimeoutSeconds: s.maxTimeoutSeconds,
        slaNote: s.slaNote,
      })),
      policy: {
        maxPerCallAtomic: this.policy.maxPerCallAtomic,
        maxPerCallLabel: formatUsdc(this.policy.maxPerCallAtomic, 4),
        maxSessionAtomic: this.policy.maxSessionAtomic,
        maxSessionLabel: formatUsdc(this.policy.maxSessionAtomic, 4),
        allowedNetworks: [...this.policy.allowedNetworks],
        allowedRecipients: [...this.policy.allowedRecipients],
      },
      budget: {
        spentAtomic: this.spentAtomic.toString(),
        spentLabel: formatUsdc(this.spentAtomic, 4),
        remainingAtomic: evaluation.remainingBeforeAtomic,
        remainingLabel: evaluation.remainingBeforeUsdc,
      },
      stagedPlan: {
        items,
        totalAtomic: evaluation.totalAtomic,
        totalLabel: evaluation.totalUsdc,
        policyAllowed: evaluation.allowed,
        policyViolations: evaluation.violations,
      },
      approvedIntentsCount: this.approvedIntents.length,
      latestIntent: this.approvedIntents.length
        ? {
            intentId: this.approvedIntents[0].intentId,
            label: this.approvedIntents[0].label,
            totalLabel: this.approvedIntents[0].totalLabel,
            itemCount: this.approvedIntents[0].items.length,
            issuedAt: this.approvedIntents[0].issuedAt,
          }
        : null,
      latestInspection: this.latestInspection,
      latestReceiptCheck: this.latestReceiptCheck,
      facts: this._readPageFacts(),
    };
  }

  updateSpendPolicy({ maxPerCallUsdc, maxSessionUsdc }) {
    const perCallAtomic = usdcToAtomicString(maxPerCallUsdc);
    const sessionAtomic = usdcToAtomicString(maxSessionUsdc);
    if (!perCallAtomic || BigInt(perCallAtomic) < 1000n || BigInt(perCallAtomic) > 10000000n) {
      return {
        ok: false,
        field: "maxPerCallUsdc",
        reason: "Per-call cap must be between $0.0010 and $10.0000 USDC.",
      };
    }
    if (!sessionAtomic || BigInt(sessionAtomic) < 5000n || BigInt(sessionAtomic) > 100000000n) {
      return {
        ok: false,
        field: "maxSessionUsdc",
        reason: "Session cap must be between $0.0050 and $100.0000 USDC.",
      };
    }
    if (BigInt(perCallAtomic) > BigInt(sessionAtomic)) {
      return {
        ok: false,
        field: "maxPerCallUsdc",
        reason: "Per-call cap cannot exceed the session cap.",
      };
    }
    this.policy.maxPerCallAtomic = perCallAtomic;
    this.policy.maxSessionAtomic = sessionAtomic;
    this.version += 1;
    this._clearFeedback("#policy-feedback");
    this.render();
    return {
      ok: true,
      version: this.version,
      policy: this.getState().policy,
      stagedPlan: this.getState().stagedPlan,
    };
  }

  stageService(serviceId, quantity = 1) {
    const svc = getServiceById(serviceId);
    if (!svc) {
      return {
        ok: false,
        field: "serviceId",
        reason: `Unknown service "${serviceId}". Choose an id from the catalog.`,
      };
    }
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
      return {
        ok: false,
        field: "quantity",
        reason: "Quantity must be a whole number between 1 and 20.",
      };
    }
    const current = this.staged.get(svc.id) || 0;
    const next = current + qty;
    if (next > 50) {
      return {
        ok: false,
        field: "quantity",
        reason: `Cannot stage more than 50 calls to ${svc.name} in one plan.`,
      };
    }
    this.staged.set(svc.id, next);
    this.version += 1;
    this._clearFeedback("#approve-feedback");
    this.render();
    return {
      ok: true,
      version: this.version,
      added: { id: svc.id, name: svc.name, quantity: qty },
      stagedPlan: this.getState().stagedPlan,
    };
  }

  setPlanQuantities(entries) {
    if (!Array.isArray(entries)) {
      return { ok: false, field: "items", reason: "Provide a list of {id, quantity} items." };
    }
    const nextMap = new Map(this.staged);
    for (const entry of entries) {
      const svc = getServiceById(entry?.id);
      if (!svc) {
        return { ok: false, field: "items", reason: `Unknown service id "${entry?.id}".` };
      }
      const qty = Number(entry?.quantity);
      if (!Number.isInteger(qty) || qty < 0 || qty > 50) {
        return { ok: false, field: "items", reason: `Quantity for ${svc.name} must be an integer from 0 to 50.` };
      }
      if (qty === 0) {
        nextMap.delete(svc.id);
      } else {
        nextMap.set(svc.id, qty);
      }
    }
    this.staged = nextMap;
    this.version += 1;
    this._clearFeedback("#approve-feedback");
    this.render();
    return {
      ok: true,
      version: this.version,
      stagedPlan: this.getState().stagedPlan,
    };
  }

  clearPlan() {
    this.staged.clear();
    this.version += 1;
    this._clearFeedback("#approve-feedback");
    this.render();
    return { ok: true, version: this.version, stagedPlan: this.getState().stagedPlan };
  }

  /**
   * Read-only preflight validation called before opening the confirmation dialog
   * and at the start of approvePaymentPlan(). Changes nothing.
   */
  checkPaymentPlan({ label, expectedVersion, expectedTotalAtomic, payerAddress = "" }) {
    const cleanedLabel = String(label || "").trim();
    if (!cleanedLabel) {
      return { ok: false, field: "label", reason: "Provide a short label or memo for this payment plan." };
    }
    if (cleanedLabel.length > 80) {
      return { ok: false, field: "label", reason: "Plan label must be 80 characters or fewer." };
    }
    if (payerAddress && !isEvmAddress(payerAddress)) {
      return {
        ok: false,
        field: "payerAddress",
        reason: "Payer EVM address must be a valid 0x-prefixed 40-hex-character address (or left blank).",
      };
    }
    const items = this._stagedItems();
    if (items.length === 0) {
      return { ok: false, field: "items", reason: "Your payment plan is empty. Stage at least one x402 service first." };
    }
    if (Number(expectedVersion) !== this.version) {
      return {
        ok: false,
        field: "expectedVersion",
        reason: `Plan changed (expected v${expectedVersion}, current is v${this.version}). Read the current state and review again.`,
      };
    }
    const evaluation = evaluateSpendPolicy(items, this.policy, this.spentAtomic.toString());
    if (expectedTotalAtomic !== undefined && String(expectedTotalAtomic) !== evaluation.totalAtomic) {
      return {
        ok: false,
        field: "expectedTotalAtomic",
        reason: `Plan total changed (expected ${formatUsdc(expectedTotalAtomic)}, current is ${evaluation.totalUsdc}). Review the updated total first.`,
      };
    }
    if (!evaluation.allowed) {
      return {
        ok: false,
        field: "policy",
        reason: evaluation.violations.join(" "),
      };
    }
    return {
      ok: true,
      label: cleanedLabel,
      items,
      itemsSummary: items.map((i) => `${i.quantity}x ${i.name} (${i.lineTotalLabel})`).join(", "),
      totalAtomic: evaluation.totalAtomic,
      totalLabel: evaluation.totalUsdc,
      remainingAfterLabel: evaluation.remainingAfterUsdc,
      network: BASE_NETWORK_CAIP,
      recipients: [...new Set(items.map((i) => i.payTo))].join(", "),
      payerAddress: normalizeAddress(payerAddress) || null,
    };
  }

  /**
   * Irreversible operation (visitor-confirmed): locks budget allocation for the staged plan
   * and emits unsigned EIP-3009 TransferWithAuthorization typed-data payloads.
   */
  approvePaymentPlan({ label, expectedVersion, expectedTotalAtomic, payerAddress = "" }) {
    const check = this.checkPaymentPlan({ label, expectedVersion, expectedTotalAtomic, payerAddress });
    if (!check.ok) {
      return check;
    }

    this.intentSeq += 1;
    const intentId = `TG402-${String(this.intentSeq).padStart(4, "0")}`;
    const issuedAt = new Date().toISOString();

    const authorizations = check.items.map((item) => ({
      serviceId: item.id,
      serviceName: item.name,
      quantity: item.quantity,
      amountAtomic: item.lineTotalAtomic,
      amountLabel: item.lineTotalLabel,
      eip712: buildEip3009TypedData({
        from: check.payerAddress,
        payTo: item.payTo,
        amountAtomic: item.lineTotalAtomic,
        validBeforeSeconds: 300,
        network: item.network,
      }),
    }));

    const record = {
      intentId,
      label: check.label,
      issuedAt,
      network: check.network,
      totalAtomic: check.totalAtomic,
      totalLabel: check.totalLabel,
      items: check.items,
      authorizations,
      custodyNote: "Unsigned EIP-712 payload only. Sign with your own wallet to submit X-PAYMENT; Tollgate402 never moves funds.",
    };

    this.spentAtomic += BigInt(check.totalAtomic);
    this.approvedIntents.unshift(record);
    this.staged.clear();
    this.version += 1;
    this._clearFeedback("#approve-feedback");
    this.render();

    return {
      ok: true,
      intentId: record.intentId,
      label: record.label,
      totalAtomic: record.totalAtomic,
      totalLabel: record.totalLabel,
      remainingBudgetLabel: formatUsdc(
        BigInt(this.policy.maxSessionAtomic) > this.spentAtomic
          ? BigInt(this.policy.maxSessionAtomic) - this.spentAtomic
          : 0n,
        4
      ),
      version: this.version,
      authorizationCount: authorizations.length,
      custodyNote: record.custodyNote,
    };
  }

  inspectChallenge(input) {
    const report = parseX402Challenge(input);
    const summary = {
      valid: report.valid,
      version: report.version,
      sourceFormat: report.sourceFormat,
      errors: report.errors,
      warnings: report.warnings,
      resource: report.resource,
      offers: report.offers,
    };
    this.latestInspection = summary;
    this.renderInspection();
    return summary;
  }

  async probeUrl(url) {
    const result = await probeX402Url(url);
    if (result.challenge) {
      this.latestInspection = {
        valid: result.challenge.valid,
        version: result.challenge.version,
        sourceFormat: result.headerPresent ? "http-402-header" : "http-402-body",
        errors: result.challenge.errors,
        warnings: result.challenge.warnings,
        resource: result.challenge.resource,
        offers: result.challenge.offers,
        probedUrl: url,
      };
      this.renderInspection();
    }
    return {
      ok: result.ok,
      status: result.status,
      reason: result.reason,
      headerPresent: Boolean(result.headerPresent),
      offers: result.challenge?.offers || [],
      errors: result.challenge?.errors || [],
      warnings: result.challenge?.warnings || [],
    };
  }

  async verifyReceipt({ txHash, expectedPayTo = "", minAmountAtomic = "", minConfirmations = 1 }) {
    const result = await verifyBaseUsdcReceipt({
      txHash,
      expectedPayTo: expectedPayTo || null,
      minAmountAtomic: minAmountAtomic || null,
      minConfirmations,
    });
    this.latestReceiptCheck = result;
    this.renderReceiptCheck();
    return result;
  }

  loadSampleChallenge(serviceId = "base-usdc-receipt-verify") {
    const svc = getServiceById(serviceId) || SERVICE_CATALOG[0];
    const header = buildReferenceHeader(svc);
    if (typeof document !== "undefined") {
      const textarea = document.querySelector("#challenge-input");
      if (textarea) textarea.value = header;
    }
    return this.inspectChallenge(header);
  }

  _clearFeedback(selector) {
    if (typeof document === "undefined") return;
    const el = document.querySelector(selector);
    if (el) {
      el.textContent = "";
      el.className = "feedback";
    }
  }

  _setFeedback(selector, text, isOk) {
    if (typeof document === "undefined") return;
    const el = document.querySelector(selector);
    if (el) {
      el.textContent = text;
      el.className = `feedback ${isOk ? "ok" : "err"}`;
    }
  }

  render() {
    if (typeof document === "undefined") return;
    this.renderCatalog();
    this.renderPlan();
    this.renderLedger();
    this.renderInspection();
    this.renderReceiptCheck();
  }

  renderCatalog() {
    const grid = document.querySelector("#catalog-grid");
    if (!grid) return;
    grid.innerHTML = SERVICE_CATALOG.map((svc) => `
      <article class="service-card" data-service-id="${escapeHtml(svc.id)}">
        <div class="service-top">
          <span class="service-cat">${escapeHtml(svc.category)}</span>
          <span class="service-price">${escapeHtml(svc.priceLabel)}</span>
        </div>
        <h3>${escapeHtml(svc.name)}</h3>
        <p>${escapeHtml(svc.summary)}</p>
        <div class="service-meta">
          <code>${escapeHtml(svc.method)} ${escapeHtml(svc.endpointPath)}</code><br>
          <span>${escapeHtml(svc.slaNote)}</span>
        </div>
        <div class="service-actions">
          <button type="button" class="btn btn-primary btn-sm" data-stage-id="${escapeHtml(svc.id)}">Stage in Plan</button>
          <button type="button" class="btn btn-secondary btn-sm" data-inspect-id="${escapeHtml(svc.id)}">Inspect 402</button>
        </div>
      </article>
    `).join("");
  }

  renderPlan() {
    const state = this.getState();
    const versionBadge = document.querySelector("#plan-version-badge");
    if (versionBadge) versionBadge.textContent = `Plan v${state.version}`;

    const perCallInput = document.querySelector("#policy-per-call");
    const sessionInput = document.querySelector("#policy-session");
    if (perCallInput && document.activeElement !== perCallInput) {
      perCallInput.value = (Number(state.policy.maxPerCallAtomic) / 1e6).toFixed(4);
    }
    if (sessionInput && document.activeElement !== sessionInput) {
      sessionInput.value = (Number(state.policy.maxSessionAtomic) / 1e6).toFixed(4);
    }

    const spentEl = document.querySelector("#budget-spent");
    const remEl = document.querySelector("#budget-remaining");
    const fillEl = document.querySelector("#budget-meter-fill");
    if (spentEl) spentEl.textContent = state.budget.spentLabel;
    if (remEl) remEl.textContent = state.budget.remainingLabel;
    if (fillEl) {
      const cap = Number(state.policy.maxSessionAtomic) || 1;
      const pct = Math.min(100, Math.round((Number(state.budget.spentAtomic) / cap) * 100));
      fillEl.style.width = `${pct}%`;
    }

    const itemsBox = document.querySelector("#plan-items");
    if (itemsBox) {
      if (state.stagedPlan.items.length === 0) {
        itemsBox.innerHTML = `<p class="empty-state">No services staged yet. Click "Stage in Plan" on any service or ask the assistant.</p>`;
      } else {
        itemsBox.innerHTML = state.stagedPlan.items.map((item) => `
          <div class="plan-item">
            <div>
              <strong>${escapeHtml(item.name)}</strong><br>
              <span class="muted">${escapeHtml(item.unitPriceLabel)} &times; ${item.quantity} = ${escapeHtml(item.lineTotalLabel)}</span>
            </div>
            <div class="plan-qty">
              <button type="button" class="btn btn-secondary btn-sm" data-qty-id="${escapeHtml(item.id)}" data-qty-val="${item.quantity - 1}" aria-label="Decrease ${escapeHtml(item.name)}">&minus;</button>
              <span>${item.quantity}</span>
              <button type="button" class="btn btn-secondary btn-sm" data-qty-id="${escapeHtml(item.id)}" data-qty-val="${item.quantity + 1}" aria-label="Increase ${escapeHtml(item.name)}">+</button>
            </div>
          </div>
        `).join("");
      }
    }

    const totalEl = document.querySelector("#plan-total");
    if (totalEl) totalEl.textContent = state.stagedPlan.totalLabel;

    const statusEl = document.querySelector("#plan-policy-status");
    if (statusEl) {
      if (state.stagedPlan.items.length === 0) {
        statusEl.textContent = "Ready to stage x402 calls within your USDC guardrails.";
        statusEl.className = "policy-status";
      } else if (state.stagedPlan.policyAllowed) {
        statusEl.textContent = "Within active spend policy (per-call and session caps satisfied).";
        statusEl.className = "policy-status ok";
      } else {
        statusEl.textContent = `Blocked by spend policy: ${state.stagedPlan.policyViolations.join(" ")}`;
        statusEl.className = "policy-status err";
      }
    }
  }

  renderLedger() {
    const ledger = document.querySelector("#intent-ledger");
    if (!ledger) return;
    if (this.approvedIntents.length === 0) {
      ledger.innerHTML = `<p class="empty-state">No payment intents issued yet. Stage services above and approve a plan to generate an unsigned EIP-3009 authorization payload.</p>`;
      return;
    }
    ledger.innerHTML = this.approvedIntents.map((intent) => `
      <article class="intent-entry">
        <div class="panel-header">
          <div>
            <strong>${escapeHtml(intent.intentId)}</strong> &mdash; ${escapeHtml(intent.label)}
          </div>
          <span class="badge">${escapeHtml(intent.totalLabel)} &bull; ${escapeHtml(intent.network)}</span>
        </div>
        <p class="muted">${escapeHtml(intent.custodyNote)} Issued ${escapeHtml(intent.issuedAt)}.</p>
        <details>
          <summary>View unsigned EIP-3009 TransferWithAuthorization JSON (${intent.authorizations.length} authorization${intent.authorizations.length === 1 ? "" : "s"})</summary>
          <pre>${escapeHtml(JSON.stringify(intent.authorizations, null, 2))}</pre>
        </details>
      </article>
    `).join("");
  }

  renderInspection() {
    const box = document.querySelector("#inspect-result");
    if (!box || !this.latestInspection) return;
    const r = this.latestInspection;
    const cls = r.valid ? (r.warnings.length ? "warn" : "ok") : "err";
    const headline = r.valid
      ? `Valid x402 v${r.version} Challenge (${r.offers.length} payment offer${r.offers.length === 1 ? "" : "s"})`
      : `Invalid x402 Challenge (${r.errors.length} error${r.errors.length === 1 ? "" : "s"})`;

    const errorsHtml = r.errors.length
      ? `<ul>${r.errors.map((e) => `<li style="color:var(--danger)">${escapeHtml(e)}</li>`).join("")}</ul>`
      : "";
    const warningsHtml = r.warnings.length
      ? `<ul>${r.warnings.map((w) => `<li style="color:var(--warn)">${escapeHtml(w)}</li>`).join("")}</ul>`
      : "";
    const offersHtml = r.offers.map((o) => `
      <dl class="kv-list">
        <dt>Scheme / Network</dt><dd>${escapeHtml(o.scheme)} on ${escapeHtml(o.networkLabel)} (<code>${escapeHtml(o.network)}</code>)</dd>
        <dt>Price</dt><dd><strong>${escapeHtml(o.amountUsdcFormatted)}</strong> (${escapeHtml(o.amountAtomic)} atomic)</dd>
        <dt>Recipient (payTo)</dt><dd><code>${escapeHtml(o.payTo || "invalid")}</code></dd>
        <dt>Asset</dt><dd><code>${escapeHtml(o.asset || "invalid")}</code> ${o.isCanonicalBaseUsdc ? '<span class="badge">Canonical Base USDC</span>' : ""}</dd>
        <dt>Timeout</dt><dd>${escapeHtml(o.maxTimeoutSeconds)}s</dd>
      </dl>
    `).join("");

    box.innerHTML = `
      <div class="verdict-banner ${cls}">${escapeHtml(headline)}</div>
      ${errorsHtml}
      ${warningsHtml}
      ${offersHtml}
    `;
  }

  renderReceiptCheck() {
    const box = document.querySelector("#receipt-result");
    if (!box || !this.latestReceiptCheck) return;
    const r = this.latestReceiptCheck;
    const cls = r.paymentVerified ? "ok" : "err";
    const transfersHtml = (r.transfers || []).length
      ? `<ul>${r.transfers.map((t) => `<li><strong>${escapeHtml(t.amountUsdcFormatted)}</strong> from <code>${escapeHtml(t.from)}</code> &rarr; <code>${escapeHtml(t.to)}</code></li>`).join("")}</ul>`
      : `<p class="muted">No Base USDC Transfer logs found.</p>`;

    box.innerHTML = `
      <div class="verdict-banner ${cls}">${escapeHtml(r.paymentVerified ? "Payment Verified on Base Mainnet" : `Not Verified (${r.status})`)}</div>
      <p>${escapeHtml(r.reason)}</p>
      <dl class="kv-list">
        <dt>Tx Hash</dt><dd><code>${escapeHtml(r.txHash)}</code></dd>
        <dt>Block / Conf.</dt><dd>${r.blockNumber ?? "—"} (${r.confirmations ?? 0} confirmations)</dd>
        <dt>RPC Source</dt><dd>${escapeHtml(r.rpcEndpoint || "—")}</dd>
      </dl>
      ${transfersHtml}
    `;
  }

  bindEvents() {
    if (typeof document === "undefined") return;

    const catalogGrid = document.querySelector("#catalog-grid");
    catalogGrid?.addEventListener("click", (event) => {
      const stageBtn = event.target.closest("[data-stage-id]");
      if (stageBtn) {
        const res = this.stageService(stageBtn.dataset.stageId, 1);
        if (!res.ok) this._setFeedback("#approve-feedback", res.reason, false);
        return;
      }
      const inspectBtn = event.target.closest("[data-inspect-id]");
      if (inspectBtn) {
        this.loadSampleChallenge(inspectBtn.dataset.inspectId);
        document.querySelector("#inspector")?.scrollIntoView({ behavior: "smooth" });
      }
    });

    const planItems = document.querySelector("#plan-items");
    planItems?.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-qty-id]");
      if (!btn) return;
      const res = this.setPlanQuantities([{ id: btn.dataset.qtyId, quantity: Number(btn.dataset.qtyVal) }]);
      if (!res.ok) this._setFeedback("#approve-feedback", res.reason, false);
    });

    document.querySelector("#policy-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const perCall = document.querySelector("#policy-per-call")?.value;
      const session = document.querySelector("#policy-session")?.value;
      const res = this.updateSpendPolicy({ maxPerCallUsdc: perCall, maxSessionUsdc: session });
      this._setFeedback(
        "#policy-feedback",
        res.ok ? `Spend caps updated (Plan v${res.version}).` : res.reason,
        res.ok
      );
    });

    document.querySelector("#clear-plan-btn")?.addEventListener("click", () => {
      this.clearPlan();
      this._setFeedback("#approve-feedback", "Staged plan cleared.", true);
    });

    document.querySelector("#approve-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const label = document.querySelector("#plan-label")?.value || "";
      const payerAddress = document.querySelector("#payer-address")?.value || "";
      const state = this.getState();
      const res = this.approvePaymentPlan({
        label,
        expectedVersion: state.version,
        expectedTotalAtomic: state.stagedPlan.totalAtomic,
        payerAddress,
      });
      this._setFeedback(
        "#approve-feedback",
        res.ok ? `Issued unsigned EIP-3009 intent ${res.intentId} (${res.totalLabel}).` : res.reason,
        res.ok
      );
      if (res.ok) {
        const labelInput = document.querySelector("#plan-label");
        if (labelInput) labelInput.value = "";
      }
    });

    document.querySelector("#inspect-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const raw = document.querySelector("#challenge-input")?.value || "";
      const res = this.inspectChallenge(raw);
      this._setFeedback(
        "#inspect-feedback",
        res.valid ? "Challenge validated." : res.errors[0] || "Invalid challenge.",
        res.valid
      );
    });

    document.querySelector("#load-sample-header-btn")?.addEventListener("click", () => {
      this.loadSampleChallenge("base-usdc-receipt-verify");
      this._setFeedback("#inspect-feedback", "Loaded canonical x402 v2 Base USDC header.", true);
    });

    document.querySelector("#probe-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const url = document.querySelector("#probe-url")?.value || "";
      this._setFeedback("#inspect-feedback", "Probing URL…", true);
      const res = await this.probeUrl(url);
      this._setFeedback("#inspect-feedback", res.reason, res.ok);
    });

    document.querySelector("#receipt-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const txHash = document.querySelector("#receipt-hash")?.value || "";
      const expectedPayTo = document.querySelector("#receipt-payto")?.value || "";
      const minAmountAtomic = document.querySelector("#receipt-min-atomic")?.value || "";
      this._setFeedback("#receipt-feedback", "Querying public Base Mainnet JSON-RPC…", true);
      const res = await this.verifyReceipt({ txHash, expectedPayTo, minAmountAtomic });
      this._setFeedback("#receipt-feedback", res.reason, res.paymentVerified);
    });
  }
}

export class App {
  static page = new TollgatePage();
}

export { buildReferenceEnvelope, buildReferenceHeader };

if (typeof document !== "undefined") {
  App.page.render();
  App.page.bindEvents();
}
