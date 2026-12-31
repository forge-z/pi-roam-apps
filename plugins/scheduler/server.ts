import {
  BACKGROUND_CONTEXT,
  callerKeyOf,
  NO_THING,
  ShareList,
  ThingsList,
  type PersonId,
  type Watchable,
  until,
  type Ctx,
  type SessionId,
  allow,
  constant,
  deny,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { channel } from "node:diagnostics_channel";
import { Agenda, History, Tools, names } from "./contract.ts";
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import {
  admitOwner,
  ServerRuntime,
  SessionAccess,
} from "@earendil-works/pi-roam/v1/server";
import { mkdir, lstat } from "node:fs/promises";
import { join } from "node:path";
import { scheduler } from "./plugin.ts";
import { openAgenda } from "./core.ts";
const switches = scheduler.thingValue(Tools, "switches", switchesValue(names));
function toolList(session: SessionId, ctx: Ctx) {
  return ctx.get(ThingsList, {
    workspace: session,
    kind: Tools.name,
    from: "",
  });
}
async function available(session: SessionId, ctx: Ctx) {
  const list = await toolList(session, ctx);
  const { rows } = await until(list.list, () => true, ctx);
  return (
    !ctx.abortSignal?.aborted &&
    rows.some((r) => r.available && r.letIn && !r.blocked && !r.hidden)
  );
}

// Never accept a scope from a browser, resolve it from the live private bridge.
// An older listener's generic q.call is not a history capability.
function pairing(session: SessionId, person: PersonId) {
  const offers: { scope: string; check(): Promise<boolean> }[] = [];
  channel("forge.telegram.scheduler.v1").publish({
    op: "history",
    session,
    person,
    offers,
  });
  if (offers.length !== 1) return;
  const [offer] = offers;
  const tuple = JSON.parse(offer.scope);
  if (
    Array.isArray(tuple) &&
    tuple.length === 5 &&
    tuple[0] === session &&
    tuple[1] === person &&
    JSON.stringify(tuple) === offer.scope
  )
    return offer;
}
async function privateAccess(
  session: SessionId,
  person: PersonId,
  ctx: Ctx,
  release: (() => void)[],
) {
  let changed = false;
  const invalidate = () => {
    changed = true;
  };
  async function hold<T>(source: Watchable<T>) {
    const watch = await source.watch(ctx);
    release.push(() => {
      void watch.stop();
    });
    watch.start(async () => invalidate());
    void watch.closed.then(invalidate);
    return watch.value;
  }
  const callerKey = callerKeyOf({ kind: "person", person });
  const marker = await toolList(session, ctx);
  const access = await ctx.get(SessionAccess, { session, callerKey });
  await hold(marker.list);
  const answer = await hold(access.answer);
  if (!answer?.ticks.includes("read")) return;
  const shares = await Promise.all(
    [NO_THING, answer.agentThing].map((thing) =>
      ctx.get(ShareList, { workspace: session, thing }),
    ),
  );
  for (const share of shares) await hold(share.list);
  // Inspect the live references together, including after the bridge call.
  return () => {
    const current = access.answer.value;
    const tools = marker.list.value;
    return (
      !ctx.abortSignal?.aborted &&
      !changed &&
      marker.state.value.kind === "live" &&
      !tools.moreAfter &&
      tools.rows.some(
        (r) => r.available && r.letIn && !r.hidden && !r.blocked,
      ) &&
      access.state.value.kind === "live" &&
      current?.agentThing === answer.agentThing &&
      current.ticks.includes("read") &&
      shares.every((share) => {
        const list = share.list.value;
        if (share.state.value.kind !== "live" || !list || list.moreAfter)
          return false;
        return (
          list.rows.some(
            (r) =>
              r.owner && r.party.kind === "person" && r.party.person === person,
          ) &&
          list.rows.every(({ party }) =>
            party.kind === "agent"
              ? party.session === session
              : party.kind === "person" && party.person === person,
          )
        );
      })
    );
  };
}
export default defineFacet((host) => {
  serveToolSwitches(host, Tools, names, switches);
  let recent: ReturnType<typeof openAgenda>["recent"] | undefined;
  host.serve(
    History,
    ({ session }, principal) => ({
      recent: async (_, ctx) => {
        const unavailable = { available: false, events: [] };
        const release: (() => void)[] = [];
        try {
          if (principal.kind !== "person" || !(await available(session, ctx)))
            return unavailable;
          const { person } = principal;
          const current = await privateAccess(session, person, ctx, release);
          if (!current?.()) return unavailable;
          const link = pairing(session, person);
          // The bridge checks Telegram availability, privateMain and listener
          // liveness. Recheck Scheduler and the exact binding after awaiting it.
          if (
            !link ||
            (await link.check()) !== true ||
            !current() ||
            !recent ||
            pairing(session, person)?.scope !== link.scope
          )
            return unavailable;
          return { available: true, events: recent(link.scope) };
        } catch {
          return unavailable;
        } finally {
          for (const stop of release) stop();
        }
      },
    }),
    { admit: admitOwner, untraced: true },
  );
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
        recent = agenda.recent;
        // A data-free local clock for optional maintenance, independent of Telegram and model turns.
        const clock = channel("forge.scheduler.maintenance.v1");
        const timer = setInterval(() => {
          if (clock.hasSubscribers) clock.publish(null);
        }, 300000);
        timer.unref();
        return {
          close() {
            clearInterval(timer);
            recent = undefined;
            agenda.close();
          },
        };
      },
      async (agenda) => agenda.close(),
    );
  });
});
