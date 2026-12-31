import type {
  BridgeConfig,
  Checkpoint,
  Pi,
  Request,
  Save,
  Transport,
} from "./bridge.ts";
import { quiet } from "./options.ts";

export type Watch = {
  check(): Promise<{
    kind: "skip" | "wait" | "reply" | "inline";
    text: string;
  }>;
  extend?(request: Request): Promise<boolean>;
  close(): void;
};

// Called on the listener's single writer line. No timer competing with the
// journal or getUpdates, and no way to rebuild a watch from a saved offset.
export function followups(
  cfg: BridgeConfig,
  pi: Pi,
  api: Transport,
  save: Save,
  signal: AbortSignal,
  verified: () => boolean,
  reverify: () => Promise<boolean>,
  now = Date.now,
) {
  let live:
    | {
        watch: Watch;
        offset: number;
        started: number;
        joinable: boolean;
        current: () => boolean;
      }
    | undefined;
  function cancel() {
    const old = live;
    live = undefined;
    old?.watch.close();
  }
  function interrupt(state: Checkpoint) {
    if (state.watching) {
      state.issue = { started: state.watching, kind: "interrupted" };
      delete state.watching;
    }
    cancel();
  }
  function eligible(state: Checkpoint) {
    return (
      !!live &&
      live.current() &&
      !state.pending &&
      state.offset === live.offset &&
      ["sent", "sent-silent", "superseded"].includes(state.delivery ?? "")
    );
  }
  // Never join just because a message arrived. Only the authenticated bridge
  // can subsequently move the offset or register the next exact input tag.
  async function before(state: Checkpoint) {
    const item = live;
    if (!item || !eligible(state)) return interrupt(state);
    const result = await item.watch.check().catch(() => undefined);
    if (live !== item || !item.current() || !result || result.kind === "skip")
      return interrupt(state);
    state.watching = item.started;
    item.joinable = result.kind === "wait";
    if (!cfg.followupRounds) interrupt(state);
  }
  function move(state: Checkpoint, offset: number) {
    if (live && cfg.followupRounds && eligible(state)) live.offset = offset;
  }
  function settle(state: Checkpoint, offset: number) {
    if (live?.offset !== offset) interrupt(state);
  }
  async function arm(request: Request, offset: number, state: Checkpoint) {
    const item = live;
    if (
      item?.joinable &&
      item.watch.extend &&
      cfg.followupRounds &&
      eligible(state) &&
      (await item.watch.extend(request).catch(() => false)) &&
      item === live &&
      item.current()
    ) {
      item.offset = offset;
      item.joinable = false;
      return;
    }
    interrupt(state);
    if (
      !cfg.followups ||
      !pi.watch ||
      !api.completion ||
      !api.peek ||
      !verified() ||
      signal.aborted
    )
      return;
    const { token, user, person, topic, session, followupRounds } = cfg,
      { started } = request;
    const current = () =>
      !signal.aborted &&
      verified() &&
      cfg.followups === true &&
      cfg.followupRounds === followupRounds &&
      cfg.token === token &&
      cfg.user === user &&
      cfg.person === person &&
      cfg.topic === topic &&
      cfg.session === session &&
      now() >= started &&
      now() - started < 3600000;
    const watch = await pi.watch(request).catch(() => undefined);
    if (!watch) return;
    live = { watch, offset, current, started, joinable: false };
    if (!current()) cancel();
  }
  async function tick(state: Checkpoint) {
    const item = live;
    if (!item || !eligible(state)) {
      const changed = !!state.watching;
      interrupt(state);
      if (changed) await save(state);
      return;
    }
    const result = await item.watch.check().catch(() => undefined);
    if (live !== item) return;
    if (result?.kind === "wait" && item.current()) {
      if (!state.watching) await save({ ...state, watching: item.started });
      return;
    }
    let reserved = false;
    try {
      if (
        (result?.kind !== "reply" &&
          !(result?.kind === "inline" && state.delivery === "superseded")) ||
        !result.text.trim() ||
        result.text.length > 4000 ||
        !item.current()
      )
        return;
      // The offset was already consumed; durably burn the single continuation
      // slot too. Never retry, even for an invalid response or timeout.
      if (!(await reverify()) || !item.current() || live !== item) return;
      const queued = await api.peek!(state.offset);
      if (
        !Array.isArray(queued) ||
        queued.length ||
        !item.current() ||
        live !== item
      )
        return;
      reserved = true;
      const issue = { started: item.started, kind: "uncertain" as const };
      await save({
        ...state,
        watching: undefined,
        issue,
        returnAttempt: now(),
        delivery: "follow-up dispatching",
      });
      const fresh = await item.watch.check().catch(() => undefined);
      if (
        fresh?.kind !== result.kind ||
        fresh.text !== result.text ||
        !item.current() ||
        live !== item
      ) {
        await save({
          ...state,
          watching: undefined,
          issue: { ...issue, kind: "interrupted" },
          delivery: "follow-up suppressed",
        });
        return;
      }
      live = undefined;
      try {
        await api.completion!(
          fresh.text,
          state.muted === true || quiet(cfg, now()),
        );
      } catch (error) {
        await save({
          ...state,
          watching: undefined,
          issue,
          delivery: "follow-up uncertain",
        });
        throw error;
      }
      await save({ ...state, watching: undefined, delivery: "follow-up sent" });
    } finally {
      if (live === item) live = undefined;
      item.watch.close();
      if (
        !reserved &&
        (state.watching ||
          result?.kind === "reply" ||
          result?.kind === "inline")
      )
        await save({
          ...state,
          watching: undefined,
          issue: { started: item.started, kind: "interrupted" },
        });
    }
  }
  return { cancel, arm, tick, before, move, settle };
}
