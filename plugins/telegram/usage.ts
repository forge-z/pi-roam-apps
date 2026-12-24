import { channel } from "node:diagnostics_channel";
import type { Pi } from "./bridge.ts";
// Optional server facet. The private main check also verifies the installation owner.
export async function usageStatus(pi: Pick<Pi, "privateMain">) {
  const bus = channel("forge.usage.status.v1");
  if (!bus.hasSubscribers || !pi.privateMain) return "";
  try {
    const offers: (() => Promise<string>)[] = [];
    bus.publish({ offers });
    const main = await pi.privateMain();
    if (!main || offers.length !== 1) return "";
    const value = await offers[0]!();
    return value && value.length <= 700 && main === (await pi.privateMain())
      ? "\n\n" + value
      : "";
  } catch {
    return "";
  }
}
