import { channel } from "node:diagnostics_channel";
import { mkdir, lstat } from "node:fs/promises";
import { join } from "node:path";
import {
  contribute,
  defineFacet,
  type Ctx,
  type PiRoamPrincipal,
  type SessionId,
  type PersonId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, admitOwner } from "@earendil-works/pi-roam/v1/server";
import { requirePrivate } from "./private.ts";
import { proactive } from "./plugin.ts";
import { Review } from "./contract.ts";
import { claim, change, empty, observe, view, type Task } from "./core.ts";
import { store } from "./store.ts";
type Context = Ctx<PiRoamPrincipal>;
type Target = {
  target: string;
  deliver: (claim: () => Promise<number>) => Promise<void>;
};
function target(session: string, person: string) {
  const offers: Target[] = [];
  channel("forge.proactive.telegram.v1").publish({ session, person, offers });
  return offers.length === 1 ? offers[0] : undefined;
}
async function tasks(session: SessionId, ctx: Context) {
  const offers: ((session: SessionId, ctx: Context) => Promise<Task | null>)[] =
    [];
  channel("forge.tasks.attention.v1").publish({ offers });
  if (offers.length !== 1) return;
  try {
    return await offers[0]!(session, ctx);
  } catch {
    return undefined;
  }
}
export default defineFacet((host) => {
  let db: ReturnType<typeof store> | undefined;
  async function sample(session: SessionId, person: PersonId, ctx: Context) {
    await requirePrivate(session, ctx);
    const before = db?.get(session, person);
    const task =
      before?.tasks && !before.paused ? await tasks(session, ctx) : undefined;
    await requirePrivate(session, ctx);
    const d = db?.get(session, person);
    if (d && before?.revision === d.revision && !d.paused) {
      observe(d, task, Date.now());
      if (d.revision !== before.revision) db?.put(session, person, d);
      return task;
    }
    return undefined;
  }
  host.serve(
    Review,
    ({ session }, principal) => ({
      change: async (input, ctx) => {
        if (principal.kind !== "person" || !db) throw Error("Unavailable");
        const person = principal.person;
        const t = await sample(session, person, ctx);
        let d = db.get(session, person);
        const now = Date.now();
        if (input.action === "get") return view(d, t, now);
        if (input.revision !== (d?.revision ?? 0))
          return view(d, t, now, "Refresh before making another change.");
        if (input.action === "clear") {
          db.clear(session, person);
          return view(undefined, undefined, now);
        }
        if (!d) {
          if (input.action !== "enable") return view(undefined, undefined, now);
          d = empty();
          db.put(session, person, d);
          return view(d, undefined, now);
        }
        const message = change(
          d,
          input,
          t,
          now,
          input.action === "alertsOn"
            ? target(session, person)?.target
            : undefined,
        );
        if (!message) db.put(session, person, d);
        return view(d, t, now, message);
      },
    }),
    { admit: admitOwner, untraced: true },
  );
  contribute(host, proactive.id("maintenance"), (self) => {
    const runtime = self.registry(ServerRuntime);
    self.open(
      async (ctx) => {
        const dir = join(runtime.value.dataDir, "server", "forge-proactive");
        await mkdir(dir, { mode: 0o700, recursive: true });
        const info = await lstat(dir);
        if (
          !info.isDirectory() ||
          info.uid !== process.getuid?.() ||
          info.mode & 0o077
        )
          throw Error("Unsafe directory");
        const local = store(join(dir, "review.sqlite"));
        db = local;
        const bus = channel("forge.scheduler.maintenance.v1");
        let running = false;
        const sweep = async () => {
          for (const row of local.enabled()) {
            if (db !== local || ctx.abortSignal?.aborted) return;
            const session = row.session as SessionId,
              person = row.person as PersonId;
            try {
              await runtime.value.host.root(
                async (root) => {
                  const observed = await sample(session, person, root);
                  if (db !== local) return;
                  const d = local.get(session, person);
                  if (
                    !d?.pin ||
                    d.paused ||
                    !claim(structuredClone(d), observed, d.pin, Date.now())
                  )
                    return;
                  const offer = target(session, person);
                  if (!offer || offer.target !== d.pin) return;
                  await offer.deliver(async () => {
                    const current = await sample(session, person, root);
                    if (
                      db !== local ||
                      ctx.abortSignal?.aborted ||
                      target(session, person)?.target !== offer.target
                    )
                      return 0;
                    const fresh = local.get(session, person);
                    if (!fresh) return 0;
                    const count = claim(
                      fresh,
                      current,
                      offer.target,
                      Date.now(),
                    );
                    if (count) local.put(session, person, fresh);
                    return count;
                  });
                },
                ctx,
                {
                  principal: {
                    kind: "person",
                    person,
                    name: "Pi Proactive (read only)",
                  },
                },
              );
            } catch {
              /* Denied, unpaired or uncertain delivery: no immediate retry. */
            }
          }
        };
        const tick = () => {
          if (running) return;
          running = true;
          void sweep()
            .catch(() => {})
            .finally(() => {
              running = false;
            });
        };
        bus.subscribe(tick);
        return () => {
          bus.unsubscribe(tick);
          db = undefined;
          local.close();
        };
      },
      async (stop) => stop(),
    );
  });
});
