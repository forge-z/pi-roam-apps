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
  check(): Promise<{ kind: "skip" | "wait" | "reply"; text: string }>;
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
    { watch: Watch; offset: number; current: () => boolean } | undefined;
  function cancel() {
    const old = live;
    live = undefined;
    old?.watch.close();
  }
  async function arm(request: Request, offset: number) {
    cancel();
    if (
      !cfg.followups ||
      !pi.watch ||
      !api.completion ||
      !api.peek ||
      !verified() ||
      signal.aborted
    )
      return;
    const { token, user, person, topic, session } = cfg,
      { started } = request;
    const current = () =>
      !signal.aborted &&
      verified() &&
      cfg.followups === true &&
      cfg.token === token &&
      cfg.user === user &&
      cfg.person === person &&
      cfg.topic === topic &&
      cfg.session === session &&
      now() >= started &&
      now() - started < 3600000;
    const watch = await pi.watch(request).catch(() => undefined);
    if (!watch) return;
    live = { watch, offset, current };
    if (!current()) cancel();
  }
  async function tick(state: Checkpoint) {
    const item = live;
    if (!item) return;
    // A report may overtake the first poll. The ordinary final() guard then
    // supersedes that reply. Only the separately verified completion qualifies.
    if (
      !item.current() ||
      state.pending ||
      state.offset !== item.offset ||
      !["sent", "sent-silent", "superseded"].includes(state.delivery ?? "")
    )
      return cancel();
    const result = await item.watch.check().catch(() => undefined);
    if (live !== item) return;
    if (result?.kind === "wait" && item.current()) return;
    try {
      if (
        result?.kind !== "reply" ||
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
      await save({ ...state, delivery: "follow-up dispatching" });
      const fresh = await item.watch.check().catch(() => undefined);
      if (
        fresh?.kind !== "reply" ||
        fresh.text !== result.text ||
        !item.current() ||
        live !== item
      ) {
        await save({ ...state, delivery: "follow-up suppressed" });
        return;
      }
      live = undefined;
      try {
        await api.completion!(
          fresh.text,
          state.muted === true || quiet(cfg, now()),
        );
      } catch (error) {
        await save({ ...state, delivery: "follow-up uncertain" });
        throw error;
      }
      await save({ ...state, delivery: "follow-up sent" });
    } finally {
      if (live === item) live = undefined;
      item.watch.close();
    }
  }
  return { cancel, arm, tick };
}
