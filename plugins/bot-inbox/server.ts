import {
  BACKGROUND_CONTEXT,
  withAbortSignal,
  type SessionId,
  contribute,
  defineFacet,
} from "@earendil-works/pi-roam/v1";
import {
  admitOwner,
  ServerRuntime,
  thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { hash } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { mkdir, lstat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inboxWatch, recentBatches } from "./inbox.ts";
import { message } from "./message.ts";
import { inboxSource } from "./source.ts";
import { botInbox, Availability, History } from "./plugin.ts";
import { available, requirePrivate } from "./private.ts";

// Resolve the destination only from the verified private listener, never an
// address supplied by the web client. This channel doesn't require Scheduler.
function pairing(session: SessionId, person: string) {
  const offers: { scope: string; check(): Promise<boolean> }[] = [];
  channel("forge.telegram.scheduler.v1").publish({
    op: "history",
    session,
    person,
    offers,
  });
  const [one] = offers;
  if (
    offers.length !== 1 ||
    !one ||
    typeof one.scope !== "string" ||
    !one.scope
  )
    return;
  const target = hash("sha256", one.scope);
  return { target, check: async () => one.check() };
}

export default defineFacet((host) => {
  thingServer(host, Availability, { implement: () => ({}) });
  let storage: DatabaseSync | undefined;
  host.serve(
    History,
    ({ session }, principal) => {
      if (principal.kind !== "person") throw Error("Owner only");
      const owner = principal.person;
      return {
        read: async (_, ctx) => {
          await requirePrivate(session, ctx);
          const link = pairing(session, owner);
          if (!link || (await link.check().catch(() => false)) !== true)
            return { linked: false, rows: [] };
          await requirePrivate(session, ctx);
          const { target } = link;
          if (pairing(session, owner)?.target !== target)
            return { linked: false, rows: [] };
          if (!storage) throw Error("Bot Inbox unavailable");
          const rows = recentBatches(
            storage,
            { session, owner, target },
            Date.now(),
          );
          return { linked: true, rows };
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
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
          storage = db;
          return () => {
            storage = undefined;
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
