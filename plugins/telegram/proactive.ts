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
          count > 13 ||
          !live() ||
          quiet(c, Date.now()) ||
          (await read()).muted ||
          !live()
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
