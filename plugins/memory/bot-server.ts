import { channel } from "node:diagnostics_channel";
import { createHash, randomUUID } from "node:crypto";
import {
  allow,
  constant,
  deny,
  eq,
  obj,
  str,
  method,
  bool,
  int,
  query,
  type FacetHost,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { requireAccess } from "./availability.ts";
import { memory } from "./plugin.ts";
import {
  BotAccess,
  BotControls,
  manage,
  access,
  result,
  status,
} from "./bots.ts";
import { parse, update } from "./core.ts";
// No notebook grants or synthetic pairing notes. A policy is per owner and Telegram account,
// while each small automatic store is scoped to a single verified chat binding.
const Policy = memory.table("bot-policy", {
  version: 1,
  columns: { owner: str(), account: str(), since: int(), revision: str() },
  key: ["owner"],
});
const Slots = memory.table("bot-slots", {
  version: 1,
  columns: {
    owner: str(),
    scope: str(),
    paused: bool(),
    since: int(),
    data: str(),
    revision: str(),
  },
  key: ["owner", "scope"],
});
const identity = { owner: str(), binding: str(), pin: str() };
const Store = memory.local("bot-store", {
  version: 1,
  params: {},
  members: {
    change: method(obj({ ...identity, input: manage }), status),
    use: method(obj({ ...identity, input: access }), result),
  },
});
const empty = { pin: "", since: 0, data: "[]", revision: "", message: "" };
const hash = (values: string[]) =>
  createHash("sha256").update(JSON.stringify(values)).digest("hex");
type Offer = { pin: string; binding: string; check: () => Promise<string> };
async function verified(session: string, person: string, main?: string) {
  const offers: Offer[] = [];
  channel("forge.telegram.private-memory.v1").publish({
    session,
    person,
    offers,
  });
  if (offers.length !== 1) return;
  const one = offers[0]!;
  if (!/^\d{4,16}:\d{1,16}$/.test(one.pin) || !one.binding) return;
  const current = await one.check().catch(() => "");
  if (!current || (main !== undefined && main !== current)) return;
  return {
    pin: one.pin,
    binding: hash([person, session, one.pin, one.binding]),
  };
}
export function botServer(host: FacetHost<PiRoamPrincipal>) {
  host.serve(Store, (_, self) => {
    const policies = self.table(Policy),
      slots = self.table(Slots);
    return {
      change: ({ owner, binding: scope, pin, input }, ctx) =>
        self.tx(async (tx) => {
          const policy = await tx.get(policies, { owner });
          const slot = scope
            ? await tx.get(slots, { owner, scope })
            : undefined;
          const account = pin.split(":")[1] ?? "";
          const revision = hash([
            owner,
            policy?.revision ?? "",
            scope,
            slot?.revision ?? "",
          ]);
          const matches = !!account && policy?.account === account;
          const action = input.action;
          if (action === "get")
            return {
              enabled: !!policy?.account,
              paired: !!pin,
              matches,
              paused: !!slot?.paused,
              suffix: (policy?.account || account).slice(-4),
              revision,
              count: parse(slot?.data ?? "[]").length,
            };
          if (input.expected !== revision)
            throw Error("Refresh before changing bot memory");
          const now = Date.now();
          if (
            action === "disable" ||
            action === "erase" ||
            action === "enable"
          ) {
            if (action === "enable" && (!account || policy?.account))
              throw Error("Verified owner pairing required");
            if (action === "erase")
              for await (const row of tx.rows(
                slots,
                query(Slots).where((r) => eq(r.owner, owner)),
              )) {
                if (row.owner === owner)
                  tx.delete(slots, { owner, scope: row.scope });
              }
            tx.put(policies, {
              owner,
              account: action === "enable" ? account : "",
              since: now,
              revision: randomUUID(),
            });
          } else {
            if (!scope || !matches) throw Error("No matching account");
            tx.put(slots, {
              owner,
              scope,
              paused: action === "clear" ? !!slot?.paused : action === "pause",
              since: now,
              data: action === "clear" ? "[]" : (slot?.data ?? "[]"),
              revision: randomUUID(),
            });
          }
          return {
            enabled: false,
            paired: false,
            matches: false,
            paused: false,
            suffix: "",
            revision: "",
            count: 0,
          };
        }, ctx),
      use: ({ owner, binding: scope, pin, input }, ctx) =>
        self.tx(async (tx) => {
          const policy = await tx.get(policies, { owner });
          if (!policy?.account || policy.account !== pin.split(":")[1])
            return empty;
          const slot = await tx.get(slots, { owner, scope });
          const since = Math.max(policy.since, slot?.since ?? 0);
          const revision = hash([policy.revision, scope, slot?.revision ?? ""]);
          if (input.at <= since || input.at > Date.now() + 30000) return empty;
          const data = slot?.data ?? "[]";
          if (input.pause && !input.peer) {
            tx.put(slots, {
              owner,
              scope,
              since: Date.now(),
              revision: randomUUID(),
              paused: true,
              data,
            });
            return { ...empty, message: "paused" };
          }
          if (slot?.paused) return empty;
          if (input.expected && input.expected !== revision) return empty;
          if (input.note) {
            const { key, text, entry } = input.note;
            if (
              !input.peer ||
              !input.expected ||
              !Number.isSafeInteger(entry) ||
              entry < 1 ||
              (!/^auto\.(style|editor|programming|language|os|runtime)$/.test(
                key,
              ) &&
                key !== "episode." + entry)
            )
              return empty;
            const notes = parse(data),
              old = notes.find((n) => n.key === key);
            const episode = key.startsWith("episode.");
            if (
              episode &&
              notes.some((n) => n.key.startsWith("episode.") && n.text === text)
            )
              return { ...empty, message: "already saved" };
            if (
              old &&
              (episode || Number(old.source.split(":").at(-1)) >= entry)
            )
              return empty;
            const next = update(data, {
              key,
              text,
              source: (episode ? "entry:" : "auto:") + owner + ":" + entry,
              revision: randomUUID(),
              expected: old?.revision ?? "",
              date: new Date().toISOString(),
            });
            if (next.data)
              tx.put(slots, {
                owner,
                scope,
                since,
                paused: false,
                revision: randomUUID(),
                data: next.data,
              });
            return { ...empty, message: next.status };
          }
          return {
            pin,
            since,
            data: input.peer ? data : "[]",
            revision,
            message: "",
          };
        }, ctx),
    };
  });
  host.serve(
    BotControls,
    ({ session }, who, _, self) => {
      const store = self.get(Store, {});
      return {
        change: async (input, ctx) => {
          if (who.kind !== "person") throw Error("Owner only");
          await requireAccess(session, ctx);
          const owner = who.person;
          const offer = await verified(session, owner);
          const identity = { owner, ...(offer ?? { pin: "", binding: "" }) };
          if (input.action !== "get")
            await store.change({ ...identity, input }, ctx);
          return store.change({ ...identity, input: { action: "get" } }, ctx);
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
  host.serve(
    BotAccess,
    (_, __, { session }, self) => {
      const store = self.get(Store, {});
      return {
        use: async (input, ctx) => {
          await requireAccess(session, ctx);
          const owner = input.person;
          const offer = await verified(session, owner, input.main);
          if (!offer || (input.peer && offer.pin !== input.peer)) return empty;
          const result = await store.use({ ...offer, owner, input }, ctx);
          if (!result.pin) return result;
          const fresh = await verified(session, owner, input.main);
          return fresh?.binding === offer.binding ? result : empty;
        },
      };
    },
    {
      admit: (_, p) =>
        constant(
          p.kind === "worker"
            ? allow({ session: p.session })
            : deny("Workers only"),
        ),
      untraced: true,
    },
  );
}
