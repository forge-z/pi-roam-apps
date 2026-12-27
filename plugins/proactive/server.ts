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
import {
  ServerRuntime,
  thingServer,
  admitOwner,
} from "@earendil-works/pi-roam/v1/server";
import { privatePath } from "./private.ts";
import { Availability, proactive } from "./plugin.ts";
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
import { configure, resolve, detach } from "./defaults.ts";
import { store } from "./store.ts";
type Context = Ctx<PiRoamPrincipal>;
type Target = {
  target: string;
  defaultsScope?: string;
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
  thingServer(host, Availability, { implement: () => ({}) });
  let db: ReturnType<typeof store> | undefined;
  function current(
    session: SessionId,
    person: PersonId,
    path: Awaited<ReturnType<typeof privatePath>>,
  ) {
    if (!db) throw Error("Unavailable");
    return resolve(
      db,
      session,
      person,
      () => target(session, person),
      Date.now(),
      path,
    );
  }
  async function sample(session: SessionId, person: PersonId, ctx: Context) {
    const first = current(session, person, await privatePath(session, ctx)),
      before = first.d;
    if (!before || before.paused || first.suspended) return;
    const task = before.tasks ? await tasks(session, ctx) : undefined;
    let returns: ReturnStatus[] | undefined;
    if (before.returnsSince && before.pin) {
      const source = target(session, person);
      if (source?.target === before.pin)
        returns = await source.returns?.().catch(() => undefined);
    }
    const latest = current(session, person, await privatePath(session, ctx)),
      d = latest.d;
    if (
      !latest.suspended &&
      d &&
      before.revision === d.revision &&
      !d.paused &&
      latest.settings?.version === first.settings?.version
    ) {
      observe(d, task, Date.now());
      observeReturns(d, returns, Date.now());
      if (d.revision !== before.revision) db?.put(session, person, d);
      return { task, revision: d.revision, pinned: !!d.pin };
    }
    return undefined;
  }
  host.serve(
    Review,
    ({ session }, principal) => ({
      change: async (input, ctx) => {
        if (principal.kind !== "person" || !db) throw Error("Unavailable");
        const person = principal.person;
        const configuring = ["universal", "override", "place", "chat"].includes(
          input.action,
        );
        // Check the rendered version before sampling. A fresh observation can
        // itself change the session revision, even when settings did not change.
        let result = "";
        if (configuring) {
          result = configure(
            db,
            session,
            person,
            current(session, person, await privatePath(session, ctx)),
            input,
            Date.now(),
          );
        }
        const observed = await sample(session, person, ctx);
        const path = await privatePath(session, ctx);
        const live = current(session, person, path),
          d = live.d;
        const t =
          observed?.revision === d?.revision ? observed?.task : undefined;
        const now = Date.now();
        const panel = async (message = "", fresh = live) => {
          const row = fresh.d;
          const state = view(
            fresh.suspended && row
              ? { ...row, tasks: false, goals: false, returnsUnavailable: true }
              : row,
            t,
            now,
            message,
          );
          if (fresh.settings) state.settings = fresh.settings;
          if (fresh.suspended) state.suspended = true;
          if (state.goals && !state.paused) {
            const result = await objective(session, ctx);
            const latest = current(
              session,
              person,
              await privatePath(session, ctx),
            );
            if (
              latest.suspended ||
              latest.d?.revision !== state.revision ||
              latest.settings?.version !== state.settings?.version
            )
              return view(
                undefined,
                undefined,
                Date.now(),
                "Refresh to see recent changes.",
              );
            state.objective = result;
          }
          return state;
        };
        if (input.action === "get" || configuring) return panel(result);
        if (input.revision !== (d?.revision ?? 0))
          return panel("Refresh before making another change.");
        if (input.action === "clear") {
          db.clear(session, person);
          return view(undefined, undefined, now);
        }
        if (!d) {
          if (input.action !== "enable") return view(undefined, undefined, now);
          const row = empty();
          db.put(session, person, row);
          return panel("", current(session, person, path));
        }
        if (
          /^(tasks|goals)(On|Off)$/.test(input.action) ||
          ((live.scope || live.suspended) &&
            /^(returns)(On|Off)$/.test(input.action))
        )
          return panel("Use Source defaults.");
        const link =
          input.action === "alertsOn" || input.action === "returnsOn"
            ? target(session, person)
            : undefined;
        if (input.action === "alertsOn" && d.pin)
          return panel("Disconnect the previous pairing first.");
        if (input.action === "alertsOn" && d.preferences?.pin !== link?.target)
          delete d.preferences;
        if (input.action === "alertsOff") detach(d, now);
        const message = change(
          d,
          { ...input, revision: d.revision },
          t,
          now,
          input.action === "returnsOn" && !link?.returns
            ? undefined
            : link?.target,
        );
        if (!message) db.put(session, person, d);
        return panel(message, current(session, person, path));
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
                  if (db !== local || !observed?.pinned) return;
                  const checked = current(
                      session,
                      person,
                      await privatePath(session, root),
                    ),
                    d = checked.d;
                  if (
                    checked.suspended ||
                    !d?.pin ||
                    d.paused ||
                    observed?.revision !== d.revision ||
                    !claim(structuredClone(d), observed.task, d.pin, Date.now())
                  )
                    return;
                  const offer = target(session, person);
                  if (!offer || offer.target !== d.pin) return;
                  await offer.deliver(async () => {
                    const observedAgain = await sample(session, person, root);
                    if (
                      db !== local ||
                      ctx.abortSignal?.aborted ||
                      target(session, person)?.target !== offer.target
                    )
                      return 0;
                    const latest = current(
                        session,
                        person,
                        await privatePath(session, root),
                      ),
                      fresh = latest.d;
                    if (
                      db !== local ||
                      ctx.abortSignal?.aborted ||
                      latest.suspended ||
                      !fresh ||
                      observedAgain?.revision !== fresh.revision
                    )
                      return 0;
                    const count = claim(
                      fresh,
                      observedAgain.task,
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
