import { trackLane } from "./availability.ts";
import { channel } from "node:diagnostics_channel";
import type { BridgeConfig, Checkpoint, Pi, Transport } from "./bridge.ts";
import { quiet } from "./options.ts";

type Link = {
  session: string;
  owner: string;
  target: string;
  main: () => Promise<string | undefined>;
};
type Hit = {
  main: string;
  current: (dispatch?: boolean) => Promise<boolean>;
} & (
  | { kind: "failure" }
  | {
      kind: "agent" | "notice";
      claim: () => boolean;
      ack: () => void;
      settle?: (status: "answered" | "unconfirmed") => void;
    }
);
type Review = {
  text: string;
  active: boolean;
  token?: string;
  toggle?: "reply" | "summary";
};
type Mode = "off" | "notice" | "agent" | "reply" | "summary";
type Inbox = {
  watchState?(
    link: Link,
    main: string,
  ): { state: "active" | "paused" | "off"; bot?: string };
  available(session: string): Promise<boolean>;
  message(hit: Hit): string | undefined;
  review(link: Link): Promise<Review>;
  change(link: Link, token: string, mode: Mode): Promise<string>;
  due(link: Link): boolean;
  dispatchCheck(link: Link, busy?: boolean): Promise<Hit | undefined>;
};
export const inboxBus = channel("forge.bot-inbox.v1");
const methods = [
  "available",
  "message",
  "review",
  "change",
  "due",
  "dispatchCheck", // Never call a legacy check that consumes on read.
] as const;
function service() {
  if (!inboxBus.hasSubscribers) return;
  const offers: Inbox[] = [];
  inboxBus.publish({ offers });
  const [one] = offers;
  if (
    offers.length === 1 &&
    methods.every((k) => typeof one?.[k] === "function")
  )
    return one;
}

// Only the verified listener can supply a menu binding. No review or setup on discovery.
const bindings = new WeakMap<
  Transport,
  { c: BridgeConfig; pi: Pi; link: Link }
>();
export async function inboxMenu(
  c: BridgeConfig,
  pi: Pi,
  api: Transport,
  main?: string,
) {
  if (!main || !api.controls || !pi.launch || !pi.taskState) return;
  const bound = bindings.get(api);
  if (bound?.c !== c || bound.pi !== pi) return;
  const inbox = service();
  if (
    inbox &&
    (await inbox.available(c.session)) &&
    (await bound.link.main()) === main
  )
    return { inbox, link: bound.link };
}

export function bindInbox(
  c: BridgeConfig,
  target: string,
  pi: Pi,
  api: Transport,
  read: () => Promise<Checkpoint>,
  verified: () => boolean,
) {
  const live = () =>
    !c.disabled && verified() && bindings.get(api)?.link === link;
  const link: Link = {
    session: c.session,
    owner: c.person,
    target,
    main: async () => {
      if (!live()) return;
      const main = await pi.privateMain?.().catch(() => undefined);
      return live() ? main : undefined;
    },
  };
  bindings.set(api, { c, pi, link });
  const heartbeat = trackLane(c, link, live);
  return async (busy = false) => {
    if (!live() || !pi.privateMain) return;
    heartbeat(busy);
    const inbox = service();
    if (
      !inbox ||
      inbox.due(link) !== true ||
      !(await inbox.available(c.session)) ||
      !live()
    )
      return;
    const hit = await inbox.dispatchCheck(link, busy);
    // A stopped watch gets one generic warning, even on a busy tick.
    if (!hit || (busy && hit.kind !== "failure") || !live()) return;
    if (
      hit.kind !== "failure" &&
      (typeof hit.claim !== "function" || typeof hit.ack !== "function")
    )
      return;
    const text = inbox.message(hit);
    if (!text) return;
    const { main, kind } = hit;
    const active = () => live() && service() === inbox;
    const current = async (dispatch = false) =>
      active() &&
      (await inbox.available(c.session)) &&
      (await hit.current(dispatch)) === true &&
      (await link.main()) === main &&
      active();
    const claim = () =>
      active() && hit.kind !== "failure" && hit.claim() === true;
    const send = async (body: string) => {
      const state = await read();
      if (!(await current(true)) || !active() || !api.send) return;
      const silent = !!state.muted || quiet(c, Date.now());
      // Agent summaries already claimed at launch. Only notices claim here.
      if (kind === "notice" && !claim()) return;
      await api.send(body, silent);
      if (kind === "notice") hit.ack();
    };
    if (kind !== "agent") await send(text);
    else if (pi.launch && (await current(true)))
      return {
        main,
        text,
        send,
        current,
        claim,
        ack: hit.ack,
        settle: hit.settle,
      };
  };
}
