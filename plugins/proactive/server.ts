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
import {
  Review,
  type State,
  goalOutcomes,
  settingsActions,
} from "./contract.ts";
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
function single<T>(name: string, query = {}) {
  const offers: T[] = [];
  channel(name).publish({ ...query, offers });
  return offers.length === 1 ? offers[0] : undefined;
}
type Attention<T> = (session: SessionId, ctx: Context) => Promise<T | null>;
async function tasks(session: SessionId, ctx: Context) {
  const read = single<Attention<Task>>("forge.tasks.attention.v1");
  try {
    return read ? await read(session, ctx) : undefined;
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
  const read = single<Attention<State["objective"]>>(
    "forge.goals.attention.v1",
  );
  try {
    if (!read) return unknown;
    const sample = await read(session, ctx);
    if (sample === null) return { ...unknown, outcome: "None" };
    if (!sample) return unknown;
    const { outcome, due, overdue } = sample;
    if (
      !goalOutcomes.some((key) => key === outcome) ||
      !Number.isFinite(Date.parse(due)) ||
      new Date(due).toISOString() !== due ||
      typeof overdue !== "boolean"
    )
      return unknown;
    return { outcome, due, overdue };
  } catch {
    return unknown;
  }
}
export default defineFacet((host) => {
  thingServer(host, Availability, { implement: () => ({}) });
  let db: ReturnType<typeof store> | undefined;
  // Bind the caller, not the path, pairing or settings. Recheck them after awaits.
  function sessionReview(session: SessionId, person: PersonId, ctx: Context) {
    const target = () =>
      single<Target>("forge.proactive.telegram.v1", { session, person });
    const path = () => privatePath(session, ctx);
    function current(place: Awaited<ReturnType<typeof privatePath>>) {
      if (!db) throw Error("Unavailable");
      return resolve(db, session, person, target, Date.now(), place);
    }
    async function sample() {
      const first = current(await path()),
        before = first.d;
      if (!before || before.paused || first.suspended) return;
      const task = before.tasks ? await tasks(session, ctx) : undefined;
      let returns: ReturnStatus[] | undefined;
      if (before.returnsSince && before.pin) {
        const source = target();
        if (source?.target === before.pin)
          returns = await source.returns?.().catch(() => undefined);
      }
      const latest = current(await path()),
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
    }
    return { current, sample, path, target };
  }
  host.serve(
    Review,
    ({ session }, principal) => ({
      change: async (input, ctx) => {
        if (principal.kind !== "person" || !db) throw Error("Unavailable");
        const person = principal.person;
        const review = sessionReview(session, person, ctx);
        const { action } = input;
        const configuring = settingsActions.some((key) => key === action);
        // Check the rendered version before sampling. A fresh observation can
        // itself change the session revision, even when settings did not change.
        let result = "";
        if (configuring) {
          result = configure(
            db,
            session,
            person,
            review.current(await review.path()),
            input,
            Date.now(),
          );
        }
        const observed = await review.sample();
        const place = await review.path();
        const live = review.current(place),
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
            const latest = review.current(await review.path());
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
        if (action === "get" || configuring) return panel(result);
        if (input.revision !== (d?.revision ?? 0))
          return panel("Refresh before making another change.");
        if (action === "clear") {
          db.clear(session, person);
          return view(undefined, undefined, now);
        }
        if (!d) {
          if (action !== "enable") return view(undefined, undefined, now);
          db.put(session, person, empty());
          return panel("", review.current(place));
        }
        if (
          /^(tasks|goals)(On|Off)$/.test(action) ||
          ((live.scope || live.suspended) && /^(returns)(On|Off)$/.test(action))
        )
          return panel("Use Source defaults.");
        const link =
          action === "alertsOn" || action === "returnsOn"
            ? review.target()
            : undefined;
        if (action === "alertsOn" && d.pin)
          return panel("Disconnect the previous pairing first.");
        if (action === "alertsOn" && d.preferences?.pin !== link?.target)
          delete d.preferences;
        if (action === "alertsOff") detach(d, now);
        const message = change(
          d,
          { ...input, revision: d.revision },
          t,
          now,
          action === "returnsOn" && !link?.returns ? undefined : link?.target,
        );
        if (!message) db.put(session, person, d);
        return panel(message, review.current(place));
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
        const stopped = () => db !== local || ctx.abortSignal?.aborted;
        let running = false;
        const sweep = async () => {
          for (const row of local.enabled()) {
            if (stopped()) return;
            const session = row.session as SessionId,
              person = row.person as PersonId;
            try {
              await runtime.value.host.root(
                async (root) => {
                  const review = sessionReview(session, person, root);
                  const observed = await review.sample();
                  if (db !== local || !observed?.pinned) return;
                  const checked = review.current(await review.path()),
                    d = checked.d;
                  if (
                    checked.suspended ||
                    !d?.pin ||
                    d.paused ||
                    observed.revision !== d.revision ||
                    !claim(structuredClone(d), observed.task, d.pin, Date.now())
                  )
                    return;
                  const offer = review.target();
                  if (!offer || offer.target !== d.pin) return;
                  await offer.deliver(async () => {
                    const observedAgain = await review.sample();
                    if (stopped() || review.target()?.target !== offer.target)
                      return 0;
                    const latest = review.current(await review.path()),
                      fresh = latest.d;
                    if (
                      stopped() ||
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
