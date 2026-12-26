import { channel } from "node:diagnostics_channel";
import { createHash, randomUUID } from "node:crypto";
import {
  contribute,
  defineFacet,
  until,
  type Ctx,
  type PiRoamPrincipal,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { goals } from "./plugin.ts";
import { Gate, Review, type State } from "./contract.ts";
import { requirePrivate } from "./private.ts";
import {
  defaults,
  attention,
  validObjective,
  verify,
  limit,
  settle,
  instruction,
  end,
  type Run,
  type Plan,
  same,
} from "./core.ts";
type Context = Ctx<PiRoamPrincipal>;
const hash = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
async function inspect(session: SessionId, ctx: Context) {
  const access = await requirePrivate(session, ctx);
  if (!access.ticks.includes("send")) throw Error("No access");
  const offers: ((session: SessionId, ctx: Context) => Promise<Plan | null>)[] =
    [];
  channel("forge.tasks.checklist.v1").publish({ offers });
  const plan = offers.length === 1 ? await offers[0]!(session, ctx) : null;
  const agent = await ctx.get(AgentKind.contract, {
    workspace: session,
    thing: access.agentThing,
  });
  const main = await until(agent.main, (m) => m !== undefined, ctx),
    model = await until(agent.model, (m) => m !== undefined, ctx);
  if (!main || !model) throw Error("Unavailable");
  const fresh = await requirePrivate(session, ctx);
  if (fresh.agentThing !== access.agentThing || !fresh.ticks.includes("send"))
    throw Error("Access changed");
  const settings = await until(agent.settings, (v) => v !== undefined, ctx);
  const local = settings.rows.find((x) => x.conversation === main);
  return {
    main,
    plan,
    binding: hash([
      access.agentThing,
      main,
      local?.model ?? model,
      local?.tools,
    ]),
  };
}
type Principal = Extract<PiRoamPrincipal, { kind: "person" }>;
type Notice = {
  target: string;
  send: (main: string, status: string, current: () => boolean) => Promise<void>;
};
function pairing(session: SessionId, person: Principal["person"]) {
  const offers: Notice[] = [];
  channel("forge.goals.telegram.v1").publish({ session, person, offers });
  return offers.length === 1 ? offers[0] : undefined;
}
type Job = Run & {
  notify: string;
  run: string;
  owner: Principal;
  binding: string;
  head: string;
  tag: string;
  checking: boolean;
  revision: string;
};
const ongoing = (j?: Job) => j?.status === "Active" || j?.status === "Paused";
export default defineFacet((host) => {
  const jobs = new Map<SessionId, Job>();
  // Rotate the empty-slot revision as well: expired starts cannot be replayed.
  const slots = new Map<SessionId, string>();
  function emptyRevision(session: SessionId) {
    let nonce = slots.get(session);
    if (!nonce) {
      if (slots.size >= 512) slots.delete(slots.keys().next().value!);
      nonce = randomUUID();
      slots.set(session, nonce);
    }
    return nonce;
  }
  let enabled = false;
  const bus = channel("forge.goals.attention.v1");
  async function read(session: SessionId, ctx: Context) {
    if (ctx.principal?.kind !== "person") throw Error("Owner only");
    await requirePrivate(session, ctx);
    const job = jobs.get(session);
    if (!enabled || (job && job.owner.person !== ctx.principal.person))
      throw Error("Unavailable");
    return job ? attention(job, Date.now()) : null;
  }
  const offer = (q: unknown) => {
    const request = q as { offers?: unknown[] };
    if (Array.isArray(request?.offers)) request.offers.push(read);
  };
  contribute(host, goals.id("loop"), (self) => {
    const runtime = self.registry(ServerRuntime);
    self.open(
      async (ctx) => {
        enabled = true;
        bus.subscribe(offer);
        async function tick(session: SessionId, j: Job) {
          if (j.checking || !ongoing(j)) return;
          const valid = () =>
            enabled &&
            jobs.get(session) === j &&
            ongoing(j) &&
            !ctx.abortSignal?.aborted;
          if (Date.now() >= j.deadline) {
            end(j, "Limited", "Time limit. Any current turn may still finish.");
            j.revision = randomUUID();
            return;
          }
          if (j.status === "Paused" && !j.tag) return;
          j.checking = true;
          try {
            const sample = () =>
              runtime.value.host.root((root) => inspect(session, root), ctx, {
                principal: j.owner,
              });
            const snap = await sample();
            if (!valid()) return;
            if (snap.binding !== j.binding) throw Error();
            await runtime.value.host.root(async (root) => {
              const gate = await root.get(Gate, { session });
              const check = await gate.check(
                { main: snap.main, tag: j.tag || undefined },
                root,
              );
              if (!valid()) return;
              if (j.tag) {
                if (check.event === "busy") return;
                const after = await sample();
                if (!valid()) return;
                if (after.binding !== j.binding) throw Error();
                j.head = check.head;
                j.tag = "";
                j.revision = randomUUID();
                settle(j, after.plan, check, Date.now());
                // Only one matched terminal transition can reach this branch. Never retry a notice.
                if (
                  j.notify &&
                  (j.status === "Completed" || j.status === "Blocked") &&
                  ["stop", "continue"].includes(check.event) &&
                  after.plan &&
                  hash(j.plan) === hash(after.plan)
                ) {
                  const peer = pairing(session, j.owner.person);
                  if (peer?.target === j.notify)
                    await peer
                      .send(
                        after.main,
                        j.status,
                        () =>
                          enabled &&
                          jobs.get(session) === j &&
                          pairing(session, j.owner.person)?.target === j.notify,
                      )
                      .catch(() => {});
                }
                return;
              }
              if (j.status !== "Active") return;
              const why = limit(j, Date.now());
              if (why) {
                end(j, "Limited", why);
                return;
              }
              if (
                check.event !== "idle" ||
                check.head !== j.head ||
                !snap.plan ||
                snap.plan.status !== "active" ||
                !same(j.plan, snap.plan) ||
                snap.plan.revision !== j.plan.revision
              )
                throw Error();
              // Recheck after the worker round trip; a grant or plan can change while waiting.
              const before = await sample();
              if (!valid() || j.status !== "Active") return;
              if (hash(before) !== hash(snap) || limit(j, Date.now()))
                throw Error();
              const id = randomUUID();
              j.tag = "Pi Goals · " + id;
              j.used++;
              j.revision = id;
              j.reason = "Waiting for this turn";
              const sent = await gate.check(
                {
                  main: snap.main,
                  tag: j.tag,
                  dispatch: {
                    id,
                    text: instruction(j.plan, j.strikes > 0),
                    expected: j.head,
                    expires: j.deadline,
                  },
                },
                root,
              );
              if (sent.event !== "sent" && valid()) throw Error();
            }, ctx);
          } catch {
            if (valid()) {
              end(
                j,
                "Blocked",
                "Access, conversation or task changed, or dispatch uncertain. Check chat.",
              );
              j.revision = randomUUID();
            }
          } finally {
            j.checking = false;
          }
        }
        const timer = setInterval(() => {
          for (const [session, j] of jobs) {
            if (
              !ongoing(j) &&
              Date.now() >
                (j.objective ? Date.parse(j.objective.due) : j.deadline) +
                  3600000
            ) {
              jobs.delete(session);
            } else if (ongoing(j)) void tick(session, j);
          }
        }, 3000);
        timer.unref();
        return timer;
      },
      async (timer) => {
        enabled = false;
        bus.unsubscribe(offer);
        slots.clear();
        clearInterval(timer);
        jobs.clear();
      },
    );
  });
  host.serve(
    Review,
    ({ session }, principal, _, self) => {
      if (principal.kind !== "person") throw Error("Owner only");
      const runtime = self.registry(ServerRuntime);
      return {
        change: async (input, ctx): Promise<State> => {
          const snap = await inspect(session, ctx);
          let j = jobs.get(session);
          if (!enabled || (j && j.owner.person !== principal.person))
            throw Error("Unavailable");
          const p = snap.plan;
          const peer = pairing(session, principal.person);
          const revision = () =>
            hash([
              snap.binding,
              p,
              j?.revision ?? emptyRevision(session),
              j?.status,
              peer?.target,
            ]);
          const canVerify = () =>
            j?.status === "Unverified" &&
            !!j.objective &&
            snap.binding === j.binding &&
            hash(j.plan) === hash(p);
          function view(reason = ""): State {
            const shown = j && ongoing(j) ? j.plan : p;
            return {
              review: j?.objective
                ? {
                    ...attention(j, Date.now())!,
                    goal: j.plan.goal,
                    criterion: j.objective.criterion,
                    evidence: j.objective.evidence,
                    verifiedAt: j.objective.verifiedAt,
                    canVerify: canVerify(),
                  }
                : undefined,
              run: j?.run ?? "",
              revision: revision(),
              goal: shown?.goal ?? "",
              steps: shown?.steps ?? [],
              done: shown?.done ?? 0,
              status: j?.status ?? "Off",
              reason:
                reason ||
                j?.reason ||
                (!p
                  ? "Start a task with Pi Tasks 0.1.2 or later."
                  : p.status !== "active"
                    ? "An active checklist is required."
                    : ""),
              running: !!j?.tag && ongoing(j),
              telegram: !!peer,
              notify: !!j?.notify,
              ready: p?.status === "active" && !ongoing(j),
              limits: j?.limits ?? defaults,
              used: j?.used ?? 0,
              spent: j?.spent ?? 0,
              strikes: j?.strikes ?? 0,
              seconds: j
                ? Math.max(0, Math.ceil((j.deadline - Date.now()) / 1000))
                : 0,
            };
          }
          if (input.action === "get") return view();
          if (
            input.revision !== revision() &&
            !(
              j &&
              input.run === j.run &&
              (input.action === "pause" || input.action === "stop")
            )
          )
            return view("State changed. Review before continuing.");
          if (input.action === "verify") {
            if (!j || input.run !== j.run || !canVerify())
              return view("This run is not available for verification.");
            if (!input.evidence || !verify(j, input.evidence, Date.now()))
              return view("Include both the source and what you observed.");
            j.revision = randomUUID();
            return view();
          }
          if (
            input.action === "start" &&
            input.limits &&
            p?.status === "active" &&
            !ongoing(j)
          ) {
            const objective = input.objective;
            if (objective && input.notify)
              return view(
                "Evidence review is local only. Turn off notifications.",
              );
            if (objective && !validObjective(objective, Date.now()))
              return view(
                "Enter a criterion and future deadline within 24 hours.",
              );
            if (input.notify && !peer)
              return view("No unique verified Telegram pairing.");
            const limits = { ...input.limits },
              expected = j?.revision;
            const check = await runtime.value.host.root(
              async (root) =>
                (await root.get(Gate, { session })).check(
                  { main: snap.main },
                  root,
                ),
              ctx,
            );
            const fresh = await inspect(session, ctx);
            if (
              !enabled ||
              jobs.get(session) !== j ||
              j?.revision !== expected ||
              input.revision !== revision() ||
              check.event !== "idle" ||
              (input.notify &&
                peer?.target !== pairing(session, principal.person)?.target) ||
              hash(snap) !== hash(fresh)
            )
              throw Error("Review again");
            const now = Date.now();
            if (objective && !validObjective(objective, now))
              return view("Review the deadline again.");
            const cap = now + limits.minutes * 60000;
            j = {
              objective: objective
                ? { criterion: objective.criterion.trim(), due: objective.due }
                : undefined,
              run: randomUUID(),
              notify: input.notify ? peer!.target : "",
              owner: principal,
              plan: p,
              limits,
              deadline: objective
                ? Math.min(cap, Date.parse(objective.due))
                : cap,
              used: 0,
              spent: 0,
              strikes: 0,
              status: "Active",
              reason: "Approved by owner",
              binding: snap.binding,
              head: check.head,
              tag: "",
              checking: false,
              revision: randomUUID(),
            };
            slots.delete(session);
            jobs.set(session, j);
            return view();
          }
          if (j && ongoing(j)) {
            if (input.action === "stop")
              end(
                j,
                "Stopped",
                "No further turns. Use Pi Stop for work already dispatched.",
              );
            else if (input.action === "pause")
              end(j, "Paused", "No new turns. Time keeps counting.");
            else if (
              input.action === "resume" &&
              j.status === "Paused" &&
              !j.tag &&
              !limit(j, Date.now()) &&
              snap.binding === j.binding &&
              hash(j.plan) === hash(p)
            )
              end(j, "Active", "Resumed");
            else return view("Cannot resume. Review the current task.");
            j.revision = randomUUID();
            return view();
          }
          return view("Unavailable. Refresh to check the current task.");
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
});
