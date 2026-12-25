import {
  createAssistantMessageEventStream,
  clampThinkingLevel,
  type AssistantMessage,
  type Models,
  type SimpleStreamOptions,
  type TranscriptContext,
  type ToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import { isDeepStrictEqual } from "node:util";
import { auto, type Plan, type Ref } from "./route.ts";
import { exhausted, limitEvent } from "./core.ts";

// Only for one live generation, never a stored request or a copy of credentials.
export type Ticket = {
  models: Models;
  policy: () => Promise<Plan>;
  eligible: (plan: Plan) => Promise<ToolCall[] | undefined>;
  usingReserve: () => boolean;
  switchToReserve: () => void;
};
function failure(aborted: boolean): AssistantMessage {
  return {
    role: "assistant",
    api: auto,
    model: auto,
    provider: auto,
    content: [],
    stopReason: aborted ? "aborted" : "error",
    timestamp: Date.now(),
    errorMessage:
      "Fallback stopped. Review the conversation and the selected models before continuing.",
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
  };
}
export function routed(
  ticket: Ticket | undefined,
  context: TranscriptContext,
  options?: SimpleStreamOptions,
) {
  const stream = createAssistantMessageEventStream();
  const signal = options?.signal;
  async function run() {
    if (!ticket || !signal || signal.aborted) throw Error();
    const { models, policy, eligible } = ticket;
    const plan = await policy();
    let partial = false,
      limit = false;
    const attempt = async (r: Ref) => {
      const m = models.getModel(r.provider, r.model);
      if (!m || m.api === auto || m.id === auto || m.contextWindow < 128000)
        throw Error();
      signal.throwIfAborted();
      // Never forward authentication, environment, provider headers, continuation
      // handles or previous request payloads to either provider. Pi resolves Use.
      const effort = clampThinkingLevel(m, plan.thinking);
      const response = models.streamSimple(
        m,
        { messages: structuredClone(context.messages) },
        {
          signal,
          sessionId: options?.sessionId,
          disableContinuation: true,
          ...(effort === "off" ? {} : { reasoning: effort }),
          maxRetries: 0,
          cacheRetention: "none",
          maxTokens: Math.min(options?.maxTokens ?? 8192, m.maxTokens),
          telemetry: options?.telemetry,
          identity: options?.identity,
          toolChoice: options?.toolChoice,
          onPayload: options?.onPayload,
          onProviderStreamEvent: (event) => {
            if (limitEvent(event)) limit = true;
          },
        },
      );
      for await (const e of response) {
        signal.throwIfAborted();
        if (e.type === "done" || e.type === "error") continue;
        if (e.partial.content.length || e.type !== "start") partial = true;
        stream.push(e);
      }
      const result = await response.result();
      signal.throwIfAborted();
      return result;
    };
    let first: AssistantMessage | undefined;
    if (!ticket.usingReserve()) {
      first = await attempt(plan.primary);
      if (
        !plan.enabled ||
        partial ||
        first.stopReason !== "error" ||
        first.content.length ||
        (!limit && !exhausted(first.errorMessage)) ||
        signal.aborted
      )
        return first;
    }
    if (
      !plan.enabled ||
      (plan.primary.provider === plan.reserve.provider &&
        plan.primary.model === plan.reserve.model)
    )
      throw Error();
    const completed = await eligible(plan);
    if (!completed) {
      if (first) return first;
      throw Error();
    }
    const fresh = await policy();
    if (!fresh.enabled || fresh.revision !== plan.revision) throw Error();
    ticket.switchToReserve();
    const answer = await attempt(plan.reserve);
    // Do not commit a tool request returned after a pause or revoked access.
    if (answer.stopReason === "toolUse") {
      const last = await policy();
      if (!last.enabled || last.revision !== plan.revision || signal.aborted)
        return { ...failure(false), usage: answer.usage };
    }
    // Never start a second chain after an alternate fails. Refuse an identical
    // tool request even if the alternate minted another call ID.
    if (answer.stopReason === "error" || answer.stopReason === "pending")
      return { ...failure(false), usage: answer.usage };
    for (const call of answer.content)
      if (call.type === "toolCall") {
        if (
          completed.some(
            (c) =>
              c.id === call.id ||
              (c.name === call.name &&
                isDeepStrictEqual(c.arguments, call.arguments)),
          )
        )
          return { ...failure(false), usage: answer.usage };
        completed.push(call);
      }
    return answer;
  }
  function finish(message: AssistantMessage) {
    const reason = message.stopReason;
    if (reason === "error" || reason === "aborted")
      stream.push({ type: "error", reason, error: message });
    else if (reason !== "pending")
      stream.push({ type: "done", reason, message });
    stream.end(message);
  }
  void run().then(finish, () => finish(failure(!!signal?.aborted)));
  return stream;
}
