import { createHash } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { quiet } from "./options.ts";
import type { BridgeConfig, Pi, Transport, Checkpoint } from "./bridge.ts";
export function offerProactive(
  c: BridgeConfig,
  target: string,
  pi: Pi,
  api: Transport,
  read: () => Promise<Checkpoint>,
  signal: AbortSignal,
  verified: () => boolean,
) {
  const bus = channel("forge.proactive.telegram.v1");
  // Stable across bridge reloads but scoped to one owner and Telegram account.
  // Unlike the individual alert target this cannot authorize message delivery.
  const defaultsScope =
    c.person && c.user
      ? createHash("sha256")
          .update(
            JSON.stringify(["forge.proactive.defaults.v1", c.person, c.user]),
          )
          .digest("hex")
      : undefined;
  const live = () => !signal.aborted && verified();
  const offer = (input: unknown) => {
    const q = input as { session: string; person: string; offers: unknown[] };
    if (
      !live() ||
      q?.session !== c.session ||
      q.person !== c.person ||
      !Array.isArray(q.offers)
    )
      return;
    q.offers.push({
      target,
      defaultsScope,
      // No content, token, conversation identity or chat history crosses this boundary.
      returns: c.followups
        ? async () => {
            if (!live() || !c.followups) return;
            const { watching, issue, delivery, returnAttempt } = await read();
            if (
              !live() ||
              (watching !== undefined && !Number.isSafeInteger(watching)) ||
              (issue !== undefined &&
                (!Number.isSafeInteger(issue?.started) ||
                  !["uncertain", "interrupted"].includes(issue?.kind))) ||
              (delivery === "follow-up dispatching" &&
                Date.now() - (returnAttempt ?? 0) < 60000)
            )
              return;
            return [
              ...(watching ? [{ started: watching, kind: "waiting" }] : []),
              ...(issue ? [{ started: issue.started, kind: issue.kind }] : []),
            ];
          }
        : undefined,
      deliver: async (claim: () => Promise<number>) => {
        if (
          !live() ||
          !pi.taskState ||
          quiet(c, Date.now()) ||
          !(await pi.taskState()).idle ||
          (await read()).muted ||
          !live()
        )
          return;
        if (quiet(c, Date.now())) return;
        const count = await claim();
        if (
          !Number.isSafeInteger(count) ||
          count < 1 ||
          count > 15 ||
          !live() ||
          quiet(c, Date.now()) ||
          (await read()).muted ||
          !live() ||
          !(await pi.taskState()).idle ||
          !live() ||
          quiet(c, Date.now())
        )
          return;
        await api.send(
          `Pi Proactive · ${count} follow-up${count === 1 ? "" : "s"} to review. Open Proactive in Pi Roam.`,
          false,
        );
      },
    });
  };
  bus.subscribe(offer);
  return () => bus.unsubscribe(offer);
}
