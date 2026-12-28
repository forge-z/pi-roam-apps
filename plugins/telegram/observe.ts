import {
  allow,
  constant,
  deny,
  until,
  type Context,
  type FacetHost,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import {
  conversationId,
  conversationKey,
} from "@earendil-works/pi-roam/v1/harness";
import { InboxDoc, LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import {
  SessionHarness,
  SessionSettings,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { completion, receipts, skip } from "./continuation.ts";
import { Continuation } from "./contract.ts";

export const serverOnly = {
  admit: (_: unknown, p: PiRoamPrincipal) =>
    constant(p.kind === "server" ? allow({}) : deny("Server only")),
  untraced: true,
} as const;
export function observe(host: FacetHost<PiRoamPrincipal>) {
  host.serve(
    Continuation,
    (_, __, ___, self) => {
      const harness = self.registry(SessionHarness),
        settings = self.registry(SessionSettings);
      let check: (() => void) | undefined;
      let follow: ((ctx: Context) => ReturnType<typeof completion>) | undefined;
      let extend: ((tag: string) => boolean) | undefined;
      let detach: (() => void) | undefined;
      const stop = () => {
        detach?.();
        extend = detach = follow = check = undefined;
      };
      self.open(async () => null, stop);
      self.on(settings, () => check?.());
      return {
        arm: async ({ main, tag, rounds }, ctx) => {
          const opened = await until(harness, (h) => h !== undefined, ctx);
          if (!opened || opened.closing || follow) return false;
          await opened.ready(ctx);
          const known = settings.value;
          if (!known?.known || known.ended || known.main !== main) return false;
          const id = conversationId(main);
          const { chain, advance, join } = receipts(id, rounds);
          const observer = opened.durable.observeCommits({
            advance,
            end: stop,
          });
          detach = () => observer.detach();
          const stamp = (s: typeof known) =>
            JSON.stringify([
              s.main,
              s.model,
              s.location,
              s.conversations.get(main),
            ]);
          const original = stamp(known);
          const childSettings = new Map<string, string>();
          check = () => {
            const s = settings.value;
            if (
              !s?.known ||
              s.ended ||
              stamp(s) !== original ||
              opened.closing ||
              opened !== harness.value
            )
              return stop();
            for (const id of chain.children.keys()) {
              const key = conversationKey(id);
              const row = s.conversations.get(key);
              const previous = childSettings.get(key);
              if (
                row?.archived ||
                (previous && JSON.stringify(row) !== previous)
              )
                return stop();
              if (row) childSettings.set(key, JSON.stringify(row));
            }
          };
          const idle = await opened.durable.commit(
            async (tx) =>
              !(await tx.doc(LiveDoc, id)).run &&
              !(await tx.doc(InboxDoc, id)).items.length,
            ctx,
          );
          if (!idle || !check) {
            stop();
            return false;
          }
          extend = (next) => join(tag, next);
          follow = async (context) => {
            check?.();
            const current = settings.value;
            if (!check || !current?.known) return skip;
            const result = await opened.durable.commit(
              (tx) => completion(tx, current, id, tag, chain),
              context,
            );
            check?.();
            return detach && !chain.invalid ? result : skip;
          };
          return true;
        },
        extend: async ({ tag }) => extend?.(tag) ?? false,
        check: async (_, ctx) => (follow ? follow(ctx) : skip),
      };
    },
    serverOnly,
  );
}
