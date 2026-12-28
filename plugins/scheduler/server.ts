import {
  BACKGROUND_CONTEXT,
  ThingsList,
  withAbortSignal,
  type Ctx,
  type SessionId,
  allow,
  constant,
  deny,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { channel } from "node:diagnostics_channel";
import { Agenda, Tools, names } from "./contract.ts";
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { mkdir, lstat } from "node:fs/promises";
import { join } from "node:path";
import { scheduler } from "./plugin.ts";
import { DatabaseSync } from "node:sqlite";
import { inboxWatch, type Inbox } from "./inbox.ts";
import { inboxSource } from "./source.ts";
import { openAgenda } from "./core.ts";
const switches = scheduler.thingValue(Tools, "switches", switchesValue(names));
async function available(session: SessionId, ctx: Ctx) {
  const list = await ctx.get(ThingsList, {
    workspace: session,
    kind: Tools.name,
    from: "",
  });
  const w = await list.list.watch(ctx);
  const enabled = w.value.rows.some(
    (r) => r.available && r.letIn && !r.blocked && !r.hidden,
  );
  await w.stop();
  return enabled && !ctx.abortSignal?.aborted;
}
export default defineFacet((host) => {
  serveToolSwitches(host, Tools, names, switches);
  host.serve(
    Agenda,
    (_, __, { session }) => ({
      manage: async (input, ctx) => {
        if (!(await available(session, ctx)))
          throw Error("Scheduler disabled here");
        const q = {
          session,
          call: undefined as undefined | ((data: object) => Promise<string>),
        };
        channel("forge.telegram.scheduler.v1").publish(q);
        return {
          status: q.call
            ? await q.call(input)
            : "No active Telegram pairing for this session.",
        };
      },
    }),
    {
      admit: (_, p) =>
        constant(
          p.kind === "worker"
            ? allow({ session: p.session })
            : deny("Workers only"),
        ),
    },
  );
  contribute(host, scheduler.id("agenda"), (self) => {
    const runtime = self.registry(ServerRuntime);
    self.open(
      async () => {
        const dir = join(runtime.value.dataDir, "server", "forge-scheduler");
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const s = await lstat(dir);
        if (!s.isDirectory() || s.uid !== process.getuid?.() || s.mode & 0o077)
          throw Error("Unsafe schedule storage");
        const agenda = openAgenda(join(dir, "agenda.sqlite"), (session) =>
          runtime.value.host.root(
            (root) => available(session as SessionId, root),
            BACKGROUND_CONTEXT,
          ),
        );
        // Separate state and private menu only. No access through the agenda
        // tool, and no remote check until the owner seeds a watch.
        const inbox = channel("forge.scheduler.inbox.v1");
        const lifetime = new AbortController();
        let db: DatabaseSync | undefined, service: Inbox | undefined;
        const offer = (q: unknown) => {
          const offers = (q as { offers?: Inbox[] } | null)?.offers;
          if (service && Array.isArray(offers)) offers.push(service);
        };
        try {
          db = new DatabaseSync(join(dir, "inbox.sqlite"));
          service = inboxWatch(db, ({ session }, request, signal, key, ready) =>
            runtime.value.host.root(
              async (root) => {
                const id = session as SessionId;
                if (!(await available(id, root))) throw Error();
                return inboxSource(
                  id,
                  root,
                  request,
                  key,
                  ready && (async () => (await available(id, root)) && ready()),
                );
              },
              withAbortSignal(
                AbortSignal.any([signal, lifetime.signal]),
                BACKGROUND_CONTEXT,
              ),
            ),
          );
          inbox.subscribe(offer);
        } catch {
          // An unavailable optional store must not bring down the ordinary agenda.
          db?.close();
          db = undefined;
          console.warn("Scheduler: Bot Inbox unavailable");
        }
        // A data-free local clock for optional maintenance, independent of Telegram and model turns.
        const clock = channel("forge.scheduler.maintenance.v1");
        const timer = setInterval(() => {
          if (clock.hasSubscribers) clock.publish(null);
        }, 300000);
        timer.unref();
        return {
          close() {
            clearInterval(timer);
            lifetime.abort();
            inbox.unsubscribe(offer);
            db?.close();
            agenda.close();
          },
        };
      },
      async (agenda) => agenda.close(),
    );
  });
});
