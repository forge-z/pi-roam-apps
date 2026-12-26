// A bounded, server-lifetime set of explicit opt-ins. No tasks or timers while off.
import timers from "node:timers/promises";
import type { PersonId, SessionId, ThingId } from "@earendil-works/pi-roam/v1";
import type { Action, Batch, Snapshot } from "./contract.ts";
import { delayed, empty, intervalMs, update, type Monitor } from "./core.ts";

export const watchLimit = 4;
export const timeoutMs = 20_000;
export type Target = { session: SessionId; owner: PersonId; agent: ThingId };
export type Cursor = { main: string; head: number; agent: ThingId };
type Sample = (before?: Cursor) => Promise<{ cursor: Cursor; batch: Batch }>;
// Hold the live privacy guard for the entire run, including idle intervals.
type Run = (
  target: Target,
  signal: AbortSignal,
  revoke: () => void,
  poll: (sample: Sample) => Promise<void>,
) => Promise<void>;
type Entry = {
  owner: PersonId;
  agent: ThingId;
  data: Monitor;
  revoke: () => void;
};

export function watches(run: Run) {
  const active = new Map<SessionId, Entry>();
  let closed = false;

  async function start(target: Target, caller?: AbortSignal) {
    const { session, owner, agent } = target;
    const controller = new AbortController();
    const ready = Promise.withResolvers<void>();
    let timer: ReturnType<typeof setTimeout>;
    function revoke() {
      if (active.get(session) !== entry) return;
      active.delete(session);
      clearTimeout(timer);
      controller.abort();
      ready.resolve();
    }
    const entry: Entry = { owner, agent, data: empty(), revoke };
    active.set(session, entry);
    caller?.addEventListener("abort", revoke, { once: true });
    timer = setTimeout(revoke, timeoutMs);
    // Only one check per session can run. Stop, timeout or loss of privacy
    // cancels the root and fences late results, even after another start.
    async function poll(sample: Sample) {
      let cursor: Cursor | undefined;
      while (active.get(session) === entry) {
        const gap = !!cursor && delayed(entry.data.now, Date.now());
        const { cursor: next, batch } = await sample(gap ? undefined : cursor);
        if (active.get(session) !== entry) return;
        if (
          next.agent !== agent ||
          (cursor && next.main !== cursor.main) ||
          delayed(batch.now, Date.now())
        )
          return;
        clearTimeout(timer);
        cursor = next;
        entry.data = update(entry.data, gap ? { ...batch, gap: true } : batch);
        ready.resolve();
        await timers.setTimeout(intervalMs, undefined, {
          signal: controller.signal,
        });
        if (active.get(session) === entry)
          timer = setTimeout(revoke, timeoutMs);
      }
    }
    void run(target, controller.signal, revoke, poll).then(revoke, revoke);
    await ready.promise;
    caller?.removeEventListener("abort", revoke);
    if (active.get(session) !== entry) throw Error("Observation unavailable");
    return entry;
  }

  return {
    async control(
      target: Target,
      action: Action,
      caller?: AbortSignal,
    ): Promise<Snapshot> {
      caller?.throwIfAborted();
      if (closed) throw Error("Observation unavailable");
      let entry = active.get(target.session);
      if (
        entry &&
        (entry.owner !== target.owner ||
          entry.agent !== target.agent ||
          action === "stop")
      ) {
        entry.revoke();
        entry = undefined;
      }
      if (!entry && action === "start") {
        if (active.size >= watchLimit)
          return { state: "full", now: Date.now() };
        entry = await start(target, caller);
      }
      const now = Date.now();
      if (!entry || entry !== active.get(target.session))
        return { state: "off", now };
      if (!entry.data.now) return { state: "starting", now };
      return { state: "running", now, data: entry.data };
    },
    close() {
      closed = true;
      for (const entry of active.values()) entry.revoke();
    },
  };
}
