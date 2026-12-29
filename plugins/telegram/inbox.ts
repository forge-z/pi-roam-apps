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
  kind: "agent" | "notice" | "failure";
  main: string;
  current: (dispatch?: boolean) => Promise<boolean>;
};
type Review = {
  text: string;
  active: boolean;
  token?: string;
  toggle?: "reply" | "summary";
};
type Mode = "off" | "notice" | "agent" | "reply" | "summary";
type Inbox = {
  available(session: string): Promise<boolean>;
  message(hit: Hit): string | undefined;
  review(link: Link): Promise<Review>;
  change(link: Link, token: string, mode: Mode): Promise<string>;
  due(link: Link): boolean;
  check(link: Link, busy?: boolean): Promise<Hit | undefined>;
};
export const inboxBus = channel("forge.bot-inbox.v1");
const methods = [
  "available",
  "message",
  "review",
  "change",
  "due",
  "check",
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
  return async (busy = false) => {
    if (!live() || !pi.privateMain) return;
    const inbox = service();
    if (
      !inbox ||
      inbox.due(link) !== true ||
      !(await inbox.available(c.session)) ||
      !live()
    )
      return;
    const hit = await inbox.check(link, busy);
    if (!hit || !live()) return;
    const text = inbox.message(hit);
    if (!text) return;
    const { main, kind } = hit;
    const current = async (dispatch = false) =>
      live() &&
      service() === inbox &&
      (await inbox.available(c.session)) &&
      (await hit.current(dispatch)) === true &&
      (await link.main()) === main &&
      live();
    const send = async (body: string) => {
      const state = await read();
      if (await current(true))
        await api.send(body, !!state.muted || quiet(c, Date.now()));
    };
    if (kind !== "agent") await send(text);
    else if (!busy && pi.launch && (await current(true)))
      return { main, text, send, current };
  };
}
