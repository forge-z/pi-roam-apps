import { channel } from "node:diagnostics_channel";
import { quiet } from "./options.ts";
import type { BridgeConfig, Pi, Transport, Checkpoint } from "./bridge.ts";
// Fixed terminal notices only. Never forward checklist text, notes or model output.
export function offerGoals(
  c: BridgeConfig,
  target: string,
  pi: Pi,
  api: Transport,
  read: () => Promise<Checkpoint>,
  signal: AbortSignal,
  verified: () => boolean,
) {
  const bus = channel("forge.goals.telegram.v1");
  const live = () => !signal.aborted && verified();
  const offer = (input: unknown) => {
    const q = input as { session: string; person: string; offers: unknown[] };
    if (
      q?.session !== c.session ||
      q.person !== c.person ||
      !Array.isArray(q.offers) ||
      !pi.privateMain ||
      !live()
    )
      return;
    q.offers.push({
      target,
      send: async (main: string, status: string, current: () => boolean) => {
        if (
          !live() ||
          !current() ||
          !main ||
          (status !== "Completed" && status !== "Blocked")
        )
          return;
        const state = await read();
        if (
          state.muted ||
          quiet(c, Date.now()) ||
          !live() ||
          (await pi.privateMain!()) !== main ||
          !live() ||
          !current() ||
          quiet(c, Date.now())
        )
          return;
        await api.send(
          status === "Completed"
            ? "Pi Goals · Checklist marked complete. Open Goals in Pi Roam."
            : "Pi Goals · Blocked. Review Goals and Tasks in Pi Roam.",
          false,
        );
      },
    });
  };
  bus.subscribe(offer);
  return () => bus.unsubscribe(offer);
}
