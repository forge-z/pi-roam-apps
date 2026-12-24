import {
  allow,
  constant,
  defineFacet,
  deny,
  until,
  AssistantEntry,
  ResetEntry,
} from "@earendil-works/pi-roam/v1";
import {
  conversationId,
  inputAuthor,
  inputDraft,
} from "@earendil-works/pi-roam/v1/harness";
import { LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import {
  SessionHarness,
  SessionSettings,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Gate, type Signal } from "./contract.ts";
import { goals } from "./plugin.ts";
// The session worker returns counters and a continuation signal, never conversation text.
export default defineFacet((host) => {
  host.serve(
    Gate,
    (_params, _caller, _admitted, self) => {
      const harness = self.registry(SessionHarness),
        settings = self.registry(SessionSettings);
      return {
        check: async ({ main, tag, dispatch }, ctx): Promise<Signal> => {
          const opened = await until(harness, (h) => h !== undefined, ctx);
          if (!opened || opened.closing) throw Error("Unavailable");
          if (dispatch) await opened.ready(ctx);
          const known = await until(settings, (v) => v !== undefined, ctx);
          if (!known?.known || known.ended || main !== known.main)
            throw Error("No main");
          const conv = await opened.durable.conversation(
            conversationId(main),
            ctx,
          );
          if (!conv) throw Error("Unavailable");
          return conv.commit(async (tx) => {
            const live = await tx.doc(LiveDoc, conv.id);
            let tokens = 0,
              head = "";
            const result = (event: Signal["event"]): Signal => ({
              event,
              tokens,
              head,
            });
            if (live.run) return result("busy");
            const page = await tx.scanEntries(
              { conversationId: conv.id, order: "descending" },
              tag && !dispatch ? 200 : 1,
            );
            head = String(page.items[0]?.id ?? 0);
            const active = settings.value;
            if (
              !active?.known ||
              active.ended ||
              main !== active.main ||
              opened.closing
            )
              return result("changed");
            if (dispatch) {
              if (
                !tag ||
                head !== dispatch.expected ||
                Date.now() >= dispatch.expires
              )
                return result("changed");
              const draft = inputDraft(
                { kind: "plugin", plugin: goals.name, name: tag },
                dispatch.text,
                [],
              );
              await conv.admit(tx, {
                ...draft,
                requestId: "forge.goals:" + dispatch.id,
              });
              return result("sent");
            }
            if (!tag) return result("idle");
            let answer: Signal["event"] | undefined;
            for (const entry of page.items) {
              const author = inputAuthor(entry);
              const m = entry.model?.[0];
              if (author)
                return result(
                  author.kind === "plugin" &&
                    author.plugin === goals.name &&
                    author.name === tag
                    ? (answer ?? "stop")
                    : "changed",
                );
              if (ResetEntry.is(entry) || m?.role === "user")
                return result("changed");
              if (!AssistantEntry.is(entry) || m?.role !== "assistant")
                continue;
              if (!m.usage) return result("changed");
              const n =
                m.usage.input +
                m.usage.output +
                m.usage.cacheWrite +
                m.usage.cacheRead;
              if (!Number.isSafeInteger(n) || n <= 0) return result("changed");
              tokens += n;
              if (!answer) {
                const text = m.content
                  .map((x) => (x.type === "text" ? x.text : ""))
                  .join("")
                  .trim();
                answer =
                  m.stopReason === "stop" && text === "GOALS_CONTINUE"
                    ? "continue"
                    : "stop";
              }
            }
            return result("changed");
          }, ctx);
        },
      };
    },
    {
      admit: (_, p) =>
        constant(p.kind === "server" ? allow({}) : deny("Server only")),
      untraced: true,
    },
  );
});
