import {
  BACKGROUND_CONTEXT,
  ThingsList,
  until,
  withAbortSignal,
  type Ctx,
  type SessionId,
  contribute,
  defineFacet,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { channel } from "node:diagnostics_channel";
import { mkdir, lstat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inboxWatch } from "./inbox.ts";
import { message } from "./message.ts";
import { inboxSource } from "./source.ts";
import { botInbox, Availability } from "./plugin.ts";
async function available(session: SessionId, ctx: Ctx) {
  const list = await ctx.get(ThingsList, {
    workspace: session,
    kind: Availability.name,
    from: "",
  });
  const { rows } = await until(list.list, () => true, ctx);
  return (
    !ctx.abortSignal?.aborted &&
    rows.some((r) => r.available && r.letIn && !r.blocked && !r.hidden)
  );
}

export default defineFacet((host) => {
  thingServer(host, Availability, { implement: () => ({}) });
  contribute(host, botInbox.id("monitor"), (self) => {
    const runtime = self.registry(ServerRuntime);
    self.open(
      async () => {
        const dir = join(runtime.value.dataDir, "server", "forge-bot-inbox");
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const stat = await lstat(dir);
        if (
          !stat.isDirectory() ||
          stat.uid !== process.getuid?.() ||
          stat.mode & 0o077
        )
          throw Error("Unsafe Bot Inbox storage");
        const inbox = channel("forge.bot-inbox.v1");
        const lifetime = new AbortController();
        const db = new DatabaseSync(join(dir, "inbox.sqlite"));
        try {
          const watch = inboxWatch(
            db,
            (link, request, signal, key, ready, attention) => {
              const id = link.session as SessionId;
              const abort = AbortSignal.any([signal, lifetime.signal]);
              const ctx = withAbortSignal(abort, BACKGROUND_CONTEXT);
              return runtime.value.host.root(async (root) => {
                const enabled = () => available(id, root);
                if (!(await enabled())) throw Error();
                const current =
                  ready &&
                  (async (login?: string) => (await enabled()) && ready(login));
                return inboxSource(id, root, request, key, current, attention);
              }, ctx);
            },
          );
          const service = {
            ...watch,
            message,
            available: async (session: string) => {
              try {
                return await runtime.value.host.root(
                  (root) => available(session as SessionId, root),
                  withAbortSignal(lifetime.signal, BACKGROUND_CONTEXT),
                );
              } catch {
                return false;
              }
            },
          };
          const offer = (q: unknown) => {
            const offers = (q as { offers?: unknown[] } | null)?.offers;
            if (
              Array.isArray(offers) &&
              !channel("forge.scheduler.inbox.v1").hasSubscribers
            )
              offers.push(service);
          };
          inbox.subscribe(offer);
          return () => {
            lifetime.abort();
            inbox.unsubscribe(offer);
            db.close();
          };
        } catch (e) {
          db.close();
          throw e;
        }
      },
      async (close) => close(),
    );
  });
});
