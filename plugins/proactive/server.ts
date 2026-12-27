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
import { Review, type State } from "./contract.ts";
import {
  claim,
  change,
  empty,
  observe,
  view,
  type Task,
  observeReturns,
  type ReturnStatus,
} from "./core.ts";
import { batchControl } from "./batch.ts";
import { store } from "./store.ts";
type Context = Ctx<PiRoamPrincipal>;
type Target = {
  target: string;
  account?: string;
  returns?: () => Promise<ReturnStatus[] | undefined>;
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
// Panel only. This source never enters stored items, maintenance or claims.
async function objective(
  session: SessionId,
  ctx: Context,
): Promise<State["objective"]> {
  const unknown = { outcome: "Unknown", due: "", overdue: false } as const;
  const offers: ((
    session: SessionId,
    ctx: Context,
  ) => Promise<State["objective"] | null>)[] = [];
  channel("forge.goals.attention.v1").publish({ offers });
  if (offers.length !== 1) return unknown;
  try {
    const sample = await offers[0]!(session, ctx);
    if (sample === null) return { ...unknown, outcome: "None" };
    if (
      !sample ||
      !["Pending", "Unknown", "Unverified", "Verified"].includes(
        sample.outcome,
      ) ||
      !Number.isFinite(Date.parse(sample.due)) ||
      new Date(sample.due).toISOString() !== sample.due ||
      typeof sample.overdue !== "boolean"
    )
      return unknown;
    return {
      outcome: sample.outcome,
      due: sample.due,
      overdue: sample.overdue,
    };
  } catch {
    return unknown;
  }
}
export default defineFacet((host) => {
  let db: ReturnType<typeof store> | undefined;
  async function sample(session: SessionId, person: PersonId, ctx: Context) {
    await requirePrivate(session, ctx);
    const before = db?.get(session, person);
    const task =
      before?.tasks && !before.paused ? await tasks(session, ctx) : undefined;
    let returns: ReturnStatus[] | undefined;
    if (before?.returnsSince && !before.paused && before.pin) {
      const source = target(session, person);
      if (source?.target === before.pin)
        returns = await source.returns?.().catch(() => undefined);
      if (target(session, person)?.target !== before.pin) returns = undefined;
    }
    await requirePrivate(session, ctx);
    const d = db?.get(session, person);
    if (d && before?.revision === d.revision && !d.paused) {
      observe(d, task, Date.now());
      observeReturns(d, returns, Date.now());
      if (d.revision !== before.revision) db?.put(session, person, d);
      return { task, revision: d.revision };
    }
    return undefined;
  }
  const batch = batchControl(() => db, target, requirePrivate);
  host.serve(
    Review,
    ({ session }, principal) => ({
      batch: async (input, ctx) => {
        if (principal.kind !== "person" || !db) throw Error("Unavailable");
        return batch(session, principal.person, input, ctx);
      },
      change: async (input, ctx) => {
        if (principal.kind !== "person" || !db) throw Error("Unavailable");
        const person = principal.person;
        const t = (await sample(session, person, ctx))?.task;
        let d = db.get(session, person);
        const now = Date.now();
        const panel = async (message = "") => {
          const state = view(d, t, now, message);
          if (state.goals && !state.paused) {
            const result = await objective(session, ctx);
            await requirePrivate(session, ctx);
            const latest = db?.get(session, person);
            if (latest?.revision !== state.revision)
              return view(
                latest,
                undefined,
                Date.now(),
                "Refresh to see recent changes.",
              );
            state.objective = result;
          }
          return state;
        };
        if (input.action === "get") return panel();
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
        const link =
          input.action === "alertsOn" || input.action === "returnsOn"
            ? target(session, person)
            : undefined;
        const message = change(
          d,
          input,
          t,
          now,
          input.action === "returnsOn" && !link?.returns
            ? undefined
            : link?.target,
        );
        if (!message) db.put(session, person, d);
        return panel(message);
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
                    observed?.revision !== d.revision ||
                    !claim(structuredClone(d), observed.task, d.pin, Date.now())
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
                    if (!fresh || current?.revision !== fresh.revision)
                      return 0;
                    const count = claim(
                      fresh,
                      current.task,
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
