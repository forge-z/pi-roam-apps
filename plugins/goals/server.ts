import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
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
import {
  thingServer,
  admitOwner,
  PersonsRemoved,
  ServerRuntime,
  Things,
} from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { serveReviews, Store, type Assessment } from "./reviews.ts";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
  Availability,
  goals,
  prefTurns,
  prefMinutes,
  prefTokens,
} from "./plugin.ts";
import { Gate, Review, type State } from "./contract.ts";
import { requirePrivate, guard } from "./private.ts";
import {
  defaults,
  attention,
  expires,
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
  controller: AbortController;
  stamp: string;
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
// Until a matched completion commits, recovery must always say Unknown.
function pending(j: Job): Assessment | undefined {
  if (!j.objective) return;
  return {
    stamp: j.stamp,
    goal: j.plan.goal,
    objective: j.objective,
    status: "Unknown",
    match: "",
  };
}
export default defineFacet((host, facet) => {
  thingServer(host, Availability, { implement: () => ({}) });
  facet.contribute(Preferences, [prefTurns, prefMinutes, prefTokens]);
  serveReviews(host);
  const starting = new Set<SessionId>();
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
  function current(session: SessionId) {
    const j = jobs.get(session);
    if (
      j &&
      Date.now() >=
        (j.objective ? expires(j.objective.due) : j.deadline + 3600000)
    ) {
      j.controller.abort();
      jobs.delete(session);
      return;
    }
    return j;
  }
  let enabled = false;
  const bus = channel("forge.goals.attention.v1");
  // Both callers check privacy before lookup; recheck after the transaction.
  async function retained(
    session: SessionId,
    job: Job | undefined,
    ctx: Context,
  ) {
    if (ctx.principal?.kind !== "person") throw Error("Owner only");
    const { review } = await (
      await ctx.get(Store, {})
    ).read({ session, person: ctx.principal.person }, ctx);
    await requirePrivate(session, ctx);
    if (!enabled || starting.has(session) || current(session) !== job)
      throw Error("Unavailable");
    return review;
  }
  async function read(session: SessionId, ctx: Context) {
    if (ctx.principal?.kind !== "person") throw Error("Owner only");
    await requirePrivate(session, ctx);
    const job = current(session);
    if (!enabled || (job && job.owner.person !== ctx.principal.person))
      throw Error("Unavailable");
    if (job && ongoing(job)) return attention(job, Date.now());
    const review = await retained(session, job, ctx);
    return review ? attention(review, Date.now()) : null;
  }
  const offer = (q: unknown) => {
    const request = q as { offers?: unknown[] };
    if (Array.isArray(request?.offers)) request.offers.push(read);
  };
  contribute(host, goals.id("loop"), (self) => {
    const runtime = self.registry(ServerRuntime);
    const store = self.get(Store, {});
    self.contribute(SessionRemoved, async (session, ctx) => {
      jobs.get(session)?.controller.abort();
      jobs.delete(session);
      slots.delete(session);
      await store.forgetSession({ session }, ctx);
    });
    self.contribute(PersonsRemoved, async (people, ctx) => {
      for (const person of people) {
        for (const [session, j] of jobs)
          if (j.owner.person === person) {
            j.controller.abort();
            jobs.delete(session);
          }
        await store.forgetPerson({ person }, ctx);
      }
    });
    self.open(
      async (ctx) => {
        await store.sweep({}, ctx);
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
            j.controller.abort();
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
                if (j.status === "Unverified" && j.objective) {
                  const next: Assessment = {
                    ...pending(j)!,
                    stamp: randomUUID(),
                    status: "Unverified",
                    match: hash([j.binding, j.plan]),
                  };
                  try {
                    if (
                      !(await store.swap(
                        {
                          session,
                          person: j.owner.person,
                          expected: j.stamp,
                          next,
                        },
                        ctx,
                      ))
                    )
                      throw Error();
                  } catch {
                    end(
                      j,
                      "Blocked",
                      "Could not save completion. Check the result manually.",
                    );
                    j.revision = randomUUID();
                  }
                  return;
                }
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
                          !j.controller.signal.aborted &&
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
            if (!ongoing(j)) j.controller.abort();
          }
        }
        let sweepAt = Date.now() + 60000;
        const timer = setInterval(() => {
          if (Date.now() >= sweepAt) {
            sweepAt = Date.now() + 60000;
            void store.sweep({}, ctx).catch(() => {}); // Retry next minute. Reads also enforce expiry.
          }
          for (const session of jobs.keys()) {
            const j = current(session);
            if (j && ongoing(j)) void tick(session, j);
          }
        }, 3000);
        timer.unref();
        return timer;
      },
      async (timer) => {
        enabled = false;
        bus.unsubscribe(offer);
        slots.clear();
        starting.clear();
        clearInterval(timer);
        for (const job of jobs.values()) job.controller.abort();
        jobs.clear();
      },
    );
  });
  host.serve(
    Review,
    ({ session }, principal, _, self) => {
      if (principal.kind !== "person") throw Error("Owner only");
      const runtime = self.registry(ServerRuntime);
      const store = self.get(Store, {});
      const key = { session, person: principal.person };
      return {
        change: async (input, ctx): Promise<State> => {
          const snap = await inspect(session, ctx);
          let j = current(session);
          if (!enabled || (j && j.owner.person !== principal.person))
            throw Error("Unavailable");
          // Live controls (especially Stop) never wait on storage. No stored
          // assessment is ever inserted into jobs or passed to the worker.
          let saved =
            j && ongoing(j) ? pending(j) : await retained(session, j, ctx);
          const p = snap.plan;
          const peer = pairing(session, principal.person);
          const revision = () =>
            hash([
              snap.binding,
              p,
              j?.revision ?? emptyRevision(session),
              j?.status,
              saved?.stamp,
              peer?.target,
            ]);
          const canVerify = () =>
            !ongoing(j) &&
            saved?.status === "Unverified" &&
            Date.now() < expires(saved.objective.due) &&
            p?.status === "completed" &&
            p.done === p.steps.length &&
            saved.match === hash([snap.binding, p]);
          function view(reason = ""): State {
            const shown = j && ongoing(j) ? j.plan : p;
            const summary =
              saved && attention(j && ongoing(j) ? j : saved, Date.now());
            return {
              review:
                saved && summary
                  ? {
                      ...summary,
                      goal: saved.goal,
                      ...saved.objective,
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
                (summary &&
                  "Saved review only. No run or approval was restored.") ||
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
          if (input.action === "verify" || input.action === "clear") {
            if (ongoing(j) || !saved || input.run !== (j?.run ?? ""))
              return view("This review is not available.");
            let next: Assessment | undefined;
            let reason = "Review deleted.";
            if (input.action === "verify") {
              if (saved.status !== "Unverified" || !canVerify())
                return view("This run is not available for verification.");
              // The checklist or agent may have changed during the store read.
              if (hash(await inspect(session, ctx)) !== hash(snap))
                throw Error("Review again");
              const updated = {
                status: saved.status,
                objective: { ...saved.objective },
                reason: "",
              };
              if (
                !input.evidence ||
                !verify(updated, input.evidence, Date.now())
              )
                return view("Include both the source and what you observed.");
              next = {
                ...saved,
                stamp: randomUUID(),
                status: "Verified",
                match: "",
                objective: updated.objective,
              };
              reason = updated.reason;
            }
            if (
              !(await store.swap({ ...key, expected: saved.stamp, next }, ctx))
            ) {
              saved = await retained(session, j, ctx);
              return view("State changed. Review before continuing.");
            }
            if (j && jobs.get(session) === j) {
              if (next) {
                end(j, "Verified", reason);
                j.revision = randomUUID();
              } else {
                jobs.delete(session);
                j = undefined;
              }
            }
            saved = next;
            slots.delete(session);
            await requirePrivate(session, ctx);
            if (!enabled || starting.has(session) || current(session) !== j)
              throw Error("Review again");
            return view(reason);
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
            const limits = { ...input.limits };
            const check = await runtime.value.host.root(
              async (root) =>
                (await root.get(Gate, { session })).check(
                  { main: snap.main },
                  root,
                ),
              ctx,
            );
            const recheck = (fresh: typeof snap) => {
              if (
                !enabled ||
                current(session) !== j ||
                input.revision !== revision() ||
                hash(snap) !== hash(fresh) ||
                (input.notify &&
                  peer?.target !== pairing(session, principal.person)?.target)
              )
                throw Error("Review again");
            };
            if (check.event !== "idle") throw Error("Review again");
            recheck(await inspect(session, ctx));
            const now = Date.now();
            if (objective && !validObjective(objective, now))
              return view("Review the deadline again.");
            const cap = now + limits.minutes * 60000;
            const job: Job = {
              controller: new AbortController(),
              stamp: randomUUID(),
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
            if (starting.has(session)) throw Error("Review again");
            const next = pending(job);
            starting.add(session);
            try {
              await guard(
                runtime.value,
                session,
                principal,
                job.controller.signal,
                () => {
                  job.controller.abort();
                  if (ongoing(job)) {
                    end(
                      job,
                      "Stopped",
                      "Access changed. Review and start again. Use Pi Stop for dispatched work.",
                    );
                    job.revision = randomUUID();
                  }
                },
              );
              job.controller.signal.throwIfAborted();
              recheck(snap);
              if (saved || next) {
                if (
                  !(await store.swap(
                    { ...key, expected: saved?.stamp ?? "", next },
                    ctx,
                  ))
                )
                  throw Error("Review again");
                // A concurrent permanent removal can race the initial insert.
                const found = await (
                  await ctx.get(Things, {})
                ).archivedOf({ workspaces: [session] }, ctx);
                if (!found.some((row) => row.workspace === session)) {
                  await store.forgetSession({ session }, ctx);
                  throw Error("Session removed");
                }
                recheck(await inspect(session, ctx));
                if (limit(job, Date.now())) throw Error("Review again");
              }
              job.controller.signal.throwIfAborted();
            } catch (error) {
              job.controller.abort();
              // A write may have committed. Invalidate every outstanding start
              // rather than guessing which assessment is still current.
              if (jobs.get(session) === j) jobs.delete(session);
              slots.delete(session);
              throw error;
            } finally {
              starting.delete(session);
            }
            slots.delete(session);
            saved = next;
            j = job;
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
            if (!ongoing(j)) j.controller.abort();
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
