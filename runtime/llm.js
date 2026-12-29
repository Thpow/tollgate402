// llm.js — the LlmClient intrinsic: an OpenAI-compatible chat-completions client.
// Changed by agentic-web. See README.md in this folder for what changed.

import { assertModelForRouter, normalizeModelName } from "./model.js";
import { ProviderError } from "./provider-error.js";
import { ProviderHttpError } from "./provider-http-error.js";

function hostOf(url) {
  try { return new URL(url).host; } catch { return url || "?"; }
}

export function isMockResponse(configuredMock, routeKind, model) {
  return !!configuredMock || routeKind === "mock" || /neuro-san-mock/.test(model || "");
}

function mockToolCall(fn, args) {
  return {
    content: "",
    toolCalls: [{
      id: `call_${fn.name}`,
      type: "function",
      function: { name: fn.name, arguments: JSON.stringify(args) },
    }],
    finishReason: "tool_calls",
    usage: null,
    model: "neuro-san-mock-browser",
  };
}

function mockToolData(messages, name) {
  for (const message of [...messages].reverse()) {
    if (message?.role !== "tool" || message.name !== name) continue;
    try {
      const receipt = JSON.parse(String(message.content || ""));
      if (receipt && typeof receipt === "object") return receipt.result ?? receipt;
    } catch {}
  }
  return null;
}

function mockFinal(content) {
  return { content, toolCalls: [], finishReason: "stop", usage: null, model: "neuro-san-mock-browser" };
}

function tollgateMockCompletion(messages, called, available, request) {
  const lower = request.toLowerCase();
  const byName = new Map(available.map((fn) => [fn.name, fn]));
  const unused = (name) => byName.get(name) && !called.has(name) ? byName.get(name) : null;
  const state = mockToolData(messages, "website_get_workbench_state");

  if (unused("website_get_workbench_state")) return mockToolCall(byName.get("website_get_workbench_state"), {});

  if (byName.has("website_approve_payment_plan")) {
    if (!state) return mockFinal("(mock) I could not read the current payment plan, so nothing was approved.");
    const plan = state.stagedPlan || {};
    if (!Array.isArray(plan.items) || !plan.items.length) {
      return mockFinal("(mock) The staged payment plan is empty, so I did not issue an EIP-3009 intent.");
    }
    if (!plan.policyAllowed) {
      const violations = (plan.policyViolations || []).join("; ") || "the active spend policy refuses it";
      return mockFinal(`(mock) The staged plan is outside policy: ${violations}. Nothing was approved.`);
    }
    if (unused("website_approve_payment_plan")) {
      const quoted = request.match(/["'`]([^"'`]{2,80})["'`]/) || request.match(/labell?ed\s+["'`]?([^"'`,.]{2,80})/i);
      return mockToolCall(byName.get("website_approve_payment_plan"), {
        label: quoted?.[1]?.trim() || "Demo payment plan",
        expectedVersion: state.version,
        expectedTotalAtomic: String(plan.totalAtomic),
      });
    }
    const approval = mockToolData(messages, "website_approve_payment_plan");
    if (approval?.ok) {
      return mockFinal(`(mock) Payment intent ${approval.intentId || "issued"} is ready as unsigned EIP-3009 typed data. Total: ${approval.totalLabel || plan.totalLabel}. No funds moved in this page.`);
    }
    return mockFinal(`(mock) The payment intent was not issued${approval?.reason ? `: ${approval.reason}` : "."}`);
  }

  if (/\binspect|challenge|payment-required\b/.test(lower) && unused("website_inspect_x402_challenge")) {
    const serviceId = lower.includes("grid") || lower.includes("scarcity")
      ? "grid-scarcity-pulse"
      : lower.includes("weather")
        ? "weather-forecast-brief"
        : lower.includes("receipt") || lower.includes("base usdc")
          ? "base-usdc-receipt-verify"
          : null;
    return mockToolCall(byName.get("website_inspect_x402_challenge"), serviceId ? { serviceId } : { challenge: request });
  }

  const txHash = request.match(/0x[a-fA-F0-9]{64}/)?.[0];
  if ((txHash || /\breceipt|verify|transaction\b/.test(lower)) && txHash && unused("website_verify_base_usdc_receipt")) {
    return mockToolCall(byName.get("website_verify_base_usdc_receipt"), { txHash });
  }

  if (/\bcap|spend|guardrail|budget\b/.test(lower) && unused("website_update_spend_policy")) {
    const amounts = [...request.matchAll(/\$\s*(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    let perCall;
    let session;
    const perCallMatch = lower.match(/per[- ]call[^$\d]*\$\s*(\d+(?:\.\d+)?)/);
    const sessionMatch = lower.match(/session[^$\d]*\$\s*(\d+(?:\.\d+)?)/);
    if (perCallMatch) perCall = Number(perCallMatch[1]);
    if (sessionMatch) session = Number(sessionMatch[1]);
    if (!perCall || !session) {
      if (amounts.length >= 2) {
        session ??= Math.max(...amounts);
        perCall ??= Math.min(...amounts);
      } else if (amounts.length === 1) {
        perCall ??= amounts[0];
        session ??= amounts[0];
      }
    }
    if (perCall && session) {
      return mockToolCall(byName.get("website_update_spend_policy"), { maxPerCallUsdc: perCall, maxSessionUsdc: session });
    }
  }

  const wantsDualStage = lower.includes("weather") && lower.includes("receipt");
  if (/\b(stage|staged|payment plan|add)\b/.test(lower) && wantsDualStage && unused("website_set_plan_quantities")) {
    const items = new Map((state?.stagedPlan?.items || []).map((item) => [item.id, item.quantity || 1]));
    items.set("base-usdc-receipt-verify", items.get("base-usdc-receipt-verify") || 1);
    items.set("weather-forecast-brief", items.get("weather-forecast-brief") || 1);
    return mockToolCall(byName.get("website_set_plan_quantities"), {
      items: [...items.entries()].map(([id, quantity]) => ({ id, quantity })),
    });
  }
  if (/\b(stage|staged|payment plan|add)\b/.test(lower) && !wantsDualStage && unused("website_stage_service")) {
    const serviceId = lower.includes("weather")
      ? "weather-forecast-brief"
      : lower.includes("grid") || lower.includes("scarcity")
        ? "grid-scarcity-pulse"
        : "base-usdc-receipt-verify";
    return mockToolCall(byName.get("website_stage_service"), { serviceId, quantity: 1 });
  }

  if (/\bissue|approve|eip-3009|payment intent\b/.test(lower) && unused("payment_auditor")) {
    return mockToolCall(byName.get("payment_auditor"), { request });
  }

  const delegation = mockToolData(messages, "payment_auditor");
  if (delegation) {
    const childText = typeof delegation.text === "string" ? delegation.text : typeof delegation.content === "string" ? delegation.content : "";
    if (childText) return mockFinal(childText.startsWith("(mock)") ? childText : `(mock) ${childText}`);
  }

  const inspection = mockToolData(messages, "website_inspect_x402_challenge");
  if (inspection) {
    return mockFinal(inspection.ok === false
      ? `(mock) The x402 challenge is invalid${inspection.reason ? `: ${inspection.reason}` : "."}`
      : `(mock) The x402 challenge parses as ${inspection.version || "an x402"} payment requirement${inspection.priceLabel ? ` for ${inspection.priceLabel}` : ""}${inspection.network ? ` on ${inspection.network}` : ""}.`);
  }
  const receipt = mockToolData(messages, "website_verify_base_usdc_receipt");
  if (receipt) {
    return mockFinal(receipt.ok
      ? `(mock) The Base USDC receipt matches: ${receipt.amountLabel || "amount verified"} to ${receipt.payTo || "the expected recipient"} with ${receipt.confirmations ?? "at least one"} confirmation(s).`
      : `(mock) The Base USDC receipt could not be verified${receipt.reason ? `: ${receipt.reason}` : "."}`);
  }
  const write = mockToolData(messages, "website_update_spend_policy") || mockToolData(messages, "website_set_plan_quantities") || mockToolData(messages, "website_stage_service");
  if (write?.ok) {
    const writePlan = write.stagedPlan || state?.stagedPlan || {};
    const writePolicy = write.policy || state?.policy || {};
    return mockFinal(`(mock) Done. The staged plan now totals ${writePlan.totalLabel || "the updated amount"}; the spend policy is ${writePolicy.maxPerCallLabel || "updated"} per call and ${writePolicy.maxSessionLabel || "updated"} per session.`);
  }
  if (state) {
    const catalog = Array.isArray(state.catalog) ? state.catalog : [];
    const rows = catalog.slice(0, 4).map((s) => `- **${s.name}** — ${s.priceLabel || s.amountAtomic || "priced in USDC"}`).join("\n");
    return mockFinal(`(mock) Tollgate402 currently exposes ${catalog.length} x402 services. Spend caps are ${state.policy?.maxPerCallLabel} per call and ${state.policy?.maxSessionLabel} per session; the staged plan totals ${state.stagedPlan?.totalLabel}.\n${rows}`);
  }
  return null;
}

export function browserMockCompletion(messages = [], tools = []) {
  const called = new Set(messages.filter((m) => m?.role === "tool" && m.name).map((m) => m.name));
  const available = (tools || []).map((tool) => tool?.function).filter((fn) => fn?.name);
  const lastUser = [...messages].reverse().find((m) => m?.role === "user");
  const request = typeof lastUser?.content === "string" ? lastUser.content : JSON.stringify(lastUser?.content || "");
  if (available.some((fn) => fn.name === "website_get_workbench_state")) {
    const tollgate = tollgateMockCompletion(messages, called, available, request);
    if (tollgate) return tollgate;
  }
  const next = available.find((fn) => !called.has(fn.name));
  if (next) {
    const args = {};
    const schema = next.parameters || {};
    for (const name of schema.required || []) args[name] = request;
    for (const name of ["request", "inquiry", "search_terms", "query", "input"]) {
      if (schema.properties?.[name] || (schema.required || []).includes(name)) args[name] ??= request;
    }
    return mockToolCall(next, args);
  }
  const results = messages.filter((m) => m?.role === "tool").map((m) => String(m.content || ""));
  const content = results.length
    ? `(mock summary) Based on the tools I consulted: ${results.join(" ").slice(0, 1200)}`
    : "(mock) I have no grounded tool output to summarize for this request.";
  return mockFinal(content);
}

//
// In production this is @langchain/openai's ChatOpenAI pointed at a router base
// URL. Here it is a direct fetch to any OpenAI-compatible endpoint (LiteLLM,
// OpenRouter, vLLM, Ollama, Docker Model Runner, or the demo mock router). The
// BYOK key is never put in the URL and is sent only to the chosen router as
// Authorization.

export class LlmClient {
  constructor({ baseUrl, apiKey, trace, mock, publisherFunded }) {
    this.baseUrl = (baseUrl || "").replace(/\/$/, "");
    this.trace = trace;
    this.mock = !!mock;
    // A publisher-funded router is paid for by the site. It needs no key and
    // never receives the visitor's.
    this.publisherFunded = !!publisherFunded;
    this.apiKey = this.publisherFunded ? "" : apiKey || "";
  }

  // messages: [{role, content, tool_calls?, tool_call_id?, name?}]
  // tools: [{type:'function', function:{name, description, parameters}}]
  // onContentDelta: (text) => void  — streamed natural-language tokens
  async chat({ model, messages, tools, origin, parentSpan, onContentDelta, signal }) {
    model = normalizeModelName(model);
    // A real (non-mock) router with no API key: refuse rather than forward the
    // placeholder "demo" to a live provider (which returns a confusing 401). This
    // happens e.g. when a shared/reloaded URL keeps the proxy router but no saved
    // BYOK profile/key is available in this browser.
    if (!this.mock && !this.publisherFunded && (!this.apiKey || this.apiKey === "demo")) {
      throw new Error(`An AI provider key is required for ${hostOf(this.baseUrl) || "the configured provider"}. Open ⚙ AI model settings, paste your key, then select Save and start. Your key stays in this browser and is sent only to the configured provider.`);
    }
    assertModelForRouter(model, this.mock, hostOf(this.baseUrl));
    const span = this.trace?.start("model_call", {
      parent: parentSpan,
      origin,
      model,
      mock: this.mock,
      routerHost: hostOf(this.baseUrl),
      endpoint: `${this.baseUrl}/chat/completions`,
      keySource: this.publisherFunded ? "none: paid for by this site" : this.apiKey ? "local BYOK (not shown)" : "none",
      toolNames: (tools || []).map((t) => t.function.name),
    });

    const body = {
      model,
      messages,
      stream: true,
    };
    if (tools && tools.length) {
      body.tools = tools;
      body.tool_choice = "auto";
    }

    try {
      if (this.baseUrl === "browser://mock") {
        signal?.throwIfAborted?.();
        const result = browserMockCompletion(messages, tools);
        if (result.content) {
          onContentDelta?.(result.content);
          this.trace?.update(span, { streamChunk: result.content });
        }
        this.trace?.end(span, {
          finishReason: result.finishReason,
          contentChars: result.content.length,
          toolCalls: result.toolCalls.map((t) => t.function.name),
          usage: null,
          mock: true,
          verifiedReal: false,
          respModel: result.model,
          routeKind: "browser-mock",
        });
        return result;
      }
      const headers = {
        "Content-Type": "application/json",
        ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
      };
      if (hostOf(this.baseUrl) === "api.anthropic.com") {
        headers["anthropic-dangerous-direct-browser-access"] = "true";
      }
      const resp = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal,
      });
      if (!resp.ok) {
        const txt = await resp.text().catch(() => "");
        // A publisher-funded router's plain-text refusal (its free allowance is used
        // up, say) is written for the visitor, so show it as it is. The trace keeps the
        // status, and an empty body falls back to the usual message.
        if (this.publisherFunded && txt.trim() && (resp.headers.get("Content-Type") || "").startsWith("text/plain")) {
          this.trace?.update(span, { httpStatus: resp.status });
          throw new Error(txt.slice(0, 300));
        }
        // The visitor gets a short message that says what to do. The trace keeps the
        // provider's reply, without the visitor's key if the provider repeats it.
        const httpError = ProviderHttpError.fromReply(resp.status, txt, this.baseUrl, this.apiKey);
        this.trace?.update(span, {
          httpStatus: resp.status,
          responseText: httpError.body,
        });
        throw httpError;
      }

      const routeKind = resp.headers.get("X-Nsdeploy-LLM-Route") || "";
      const result = await this._readSse(resp, onContentDelta, span, signal);
      const respMock = isMockResponse(this.mock, routeKind, result.model);
      this.trace?.end(span, {
        finishReason: result.finishReason,
        contentChars: result.content.length,
        toolCalls: result.toolCalls.map((t) => t.function.name),
        usage: result.usage,
        mock: respMock,
        verifiedReal: !respMock && !!result.model,
        respModel: result.model,
        routeKind,
      });
      return result;
    } catch (err) {
      const friendlyError = ProviderError.friendly(err, this.baseUrl);
      // Trace a stopped call by why its signal stopped it, whatever error the client gave:
      // steering stops it with an AbortError, the message's deadline with a TimeoutError.
      if (signal?.aborted && signal.reason?.name === "AbortError") {
        this.trace?.end(span, { status: "steered", interrupted: true });
      } else {
        this.trace?.fail(span, signal?.aborted ? signal.reason : friendlyError);
      }
      throw friendlyError;
    }
  }

  async _readSse(resp, onContentDelta, span, signal) {
    const reader = resp.body.getReader();
    const cancel = () => reader.cancel(signal?.reason).catch(() => {});
    signal?.addEventListener("abort", cancel, { once: true });
    if (signal?.aborted) {
      await cancel();
      signal.throwIfAborted();
    }
    const dec = new TextDecoder();
    let buf = "";
    let content = "";
    const toolCalls = []; // one slot per call: its index when free, otherwise the next one
    // byIndex: each index (null for none) -> the slot its latest piece went to.
    // byId: each call id -> its slot.
    const slots = { byIndex: new Map(), byId: new Map() };
    let finishReason = null;
    let usage = null;
    let model = null;

    const handleChunk = (json) => {
      if (json.model) model = json.model;
      if (json.usage) usage = json.usage;
      const choice = json.choices?.[0];
      if (!choice) return;
      const delta = choice.delta || {};
      if (delta.content) {
        content += delta.content;
        if (!signal?.aborted) {
          onContentDelta?.(delta.content);
          this.trace?.update(span, { streamChunk: delta.content });
        }
      }
      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          const idx = LlmClient.toolCallSlot(toolCalls, tc, slots);
          if (!toolCalls[idx]) toolCalls[idx] = { id: tc.id, type: "function", function: { name: "", arguments: "" } };
          if (tc.id) toolCalls[idx].id = tc.id;
          if (tc.function?.name) toolCalls[idx].function.name += tc.function.name;
          if (tc.function?.arguments) toolCalls[idx].function.arguments += tc.function.arguments;
          // Gemini 3 puts a thought signature here. It rejects the next request unless
          // the signature comes back on the same call, so keep the field as received.
          if (tc.extra_content) toolCalls[idx].extra_content = tc.extra_content;
        }
      }
      if (choice.finish_reason) finishReason = choice.finish_reason;
    };

    try {
      for (;;) {
        const { value, done } = await reader.read();
        signal?.throwIfAborted();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line || !line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") continue;
          try {
            handleChunk(JSON.parse(payload));
          } catch {
            /* ignore malformed keep-alive lines */
          }
        }
      }
    } finally {
      signal?.removeEventListener("abort", cancel);
    }

    // A call with no arguments can arrive as ""; send it back as valid JSON.
    for (const t of toolCalls) if (t && !t.function.arguments.trim()) t.function.arguments = "{}";

    return { content, toolCalls: toolCalls.filter(Boolean), finishReason, usage, model };
  }

  /**
   * Return the slot in toolCalls that one streamed tool-call piece belongs to.
   *
   * A piece with the id of a call already started continues that call, even when pieces
   * of two calls interleave. Otherwise the piece goes to the current call at its index.
   * Most routers number each call and send its id on the first piece. Some routers
   * (LiteLLM, MLflow, older Ollama) number every call 0, so a new id starts a new call.
   * Gemini sends no index (or index null), sometimes with an empty id, so with no index a
   * second function name starts a new call too. A new call takes the slot its index names
   * when that slot is free, so calls keep the router's order even if they start out of order.
   *
   * :param toolCalls: The calls put together so far, one per slot.
   * :param piece: One entry of a chunk's delta.tool_calls.
   * :param slots: This stream's lookups, updated here. byIndex maps each index (null for
   *     pieces with no index) to the slot its latest piece went to, and byId maps each call
   *     id to its slot, so no lookup scans toolCalls.
   * :return: The slot number.
   */
  static toolCallSlot(toolCalls, piece, slots) {
    const index = Number.isInteger(piece.index) ? piece.index : null;
    let slot = piece.id ? slots.byId.get(piece.id) : undefined;
    if (slot === undefined) {
      slot = slots.byIndex.get(index);
      const call = slot === undefined ? undefined : toolCalls[slot];
      // A new id starts a new call. With no index, so does a second name: numbered pieces
      // may split a name, but a call with no index sends its name once.
      const secondName = index === null && piece.function?.name && call?.function?.name;
      if (!call || (piece.id && call.id) || secondName) {
        // A reused index, or no index, puts the new call at the end.
        slot = index !== null && !toolCalls[index] ? index : toolCalls.length;
      }
    }
    slots.byIndex.set(index, slot);
    // The caller gives the call this id, so later pieces with it find the call here.
    if (piece.id) slots.byId.set(piece.id, slot);
    return slot;
  }
}
