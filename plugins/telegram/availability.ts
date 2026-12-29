import { setTimeout as sleep } from "node:timers/promises";
import type { BridgeConfig } from "./bridge.ts";
import type { inboxMenu } from "./inbox.ts";

type Menu = NonNullable<Awaited<ReturnType<typeof inboxMenu>>>;
type Link = Menu["link"];
type Lane = {
  user: string;
  live: () => boolean;
  tick?: { at: number; busy: boolean };
};

// Only the verified listener owns the link. Don't keep it (or its transport)
// alive after stop/rebind. No checkpoint, transcript or taskState reads.
const lanes = new WeakMap<Link, Lane>();
let directory: WeakRef<Link>[] = [];
export function trackLane(c: BridgeConfig, link: Link, live: () => boolean) {
  const user = c.user;
  const lane: Lane = {
    user,
    live: () =>
      live() &&
      c.user === user &&
      c.person === link.owner &&
      c.session === link.session,
  };
  lanes.set(link, lane);
  directory = directory.filter((ref) => ref.deref());
  directory.push(new WeakRef(link));
  return (busy: boolean) => {
    lane.tick = { at: Date.now(), busy };
  };
}

function status(lane: Lane) {
  if (!lane.tick) return "no tick yet";
  const age = Date.now() - lane.tick.at;
  if (age < 0 || age > 60000) return "stale tick";
  return lane.tick.busy ? "busy" : "idle";
}

export async function availability(
  { inbox, link }: Menu,
  main: string,
  recheck: () => Promise<Menu | undefined>,
) {
  const here = lanes.get(link);
  if (!inbox.watchState || !here?.user || !link.owner || !here.live()) return;
  // An unavailable peer must not stall the requesting listener's update loop.
  const deadline = sleep(2500, undefined, { ref: false });
  const within = <T>(check: Promise<T>) => Promise.race([check, deadline]);
  const peers = await Promise.all(
    directory.map(async (ref) => {
      const peer = ref.deref();
      if (!peer || peer === link || peer.owner !== link.owner) return;
      const lane = lanes.get(peer);
      if (!lane || lane.user !== here.user || !lane.live()) return;
      try {
        if (
          (await within(inbox.available(peer.session))) !== true ||
          !lane.live()
        )
          return;
        // privateMain checks Telegram access and owner-only sharing, not content.
        const key = await within(peer.main());
        if (
          key &&
          lane.live() &&
          (await within(inbox.available(peer.session))) === true
        )
          return { link: peer, lane, main: key };
      } catch {
        // Don't reveal inaccessible pairings, including via an error or count.
      }
    }),
  );
  const current = await recheck();
  if (current?.inbox !== inbox || current.link !== link || !here.live()) return;
  const lines = [];
  for (const item of [{ link, lane: here, main }, ...peers]) {
    if (!item || !item.lane.live()) continue;
    const { state, bot } = inbox.watchState(item.link, item.main);
    const label = item.link === link ? "This bot" : "Other bot";
    if (state === "active") {
      const name =
        typeof bot === "string" && /^[a-z][a-z0-9_]{0,23}$/.test(bot)
          ? bot
          : "identity unconfirmed";
      lines.push(`${label} · ${name} — Watch enabled · ${status(item.lane)}`);
    } else if (state === "paused") lines.push(`${label} — Watch paused`);
    else if (state === "off") lines.push(`${label} — Watch disabled`);
  }
  return `Bot Inbox · Availability\n\n${lines.join("\n")}\n\nIdle/busy: scheduled work at the last tick (≤60 s), not agent or mailbox reachability.`;
}
