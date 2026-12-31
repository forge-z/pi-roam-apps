import {
  arr,
  eq,
  json,
  method,
  obj,
  PersonId,
  SessionId,
  str,
  type FacetHost,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import {
  MAX_REPOS,
  repository,
  request,
  saved,
  type Request,
} from "./contract.ts";
import { tracker } from "./plugin.ts";

const scope = { session: SessionId, owner: PersonId };
const Repositories = tracker.table("repositories", {
  version: 1,
  columns: { ...scope, names: json(arr(str()), { version: 1 }) },
  key: ["session", "owner"],
  indexes: { by_owner: ["owner"] },
});
export const Store = tracker.local("store", {
  version: 1,
  params: {},
  members: {
    apply: method(obj({ ...scope, input: request }), saved),
    forgetSession: method(obj({ session: SessionId })),
    forgetOwner: method(obj({ owner: PersonId })),
  },
});

export function edit(names: string[], input: Request) {
  const { action } = input;
  if (action === "list") return { names, message: "" };
  if (action === "clear") return { names: [], message: "" };
  const name = repository(input.name);
  if (!name)
    return { names, message: "Use owner/repository, not a URL or token." };
  if (action === "add") {
    if (names.includes(name))
      return { names, message: "Already tracked in this chat." };
    if (names.length >= MAX_REPOS)
      return { names, message: `Limit: ${MAX_REPOS} repositories per chat.` };
    return { names: [...names, name], message: "" };
  }
  if (!names.includes(name))
    return { names, message: "Repository not tracked in this chat." };
  return {
    names: action === "remove" ? names.filter((item) => item !== name) : names,
    message: "",
  };
}

export function serveStore(host: FacetHost<PiRoamPrincipal>) {
  host.serve(
    Store,
    (_, self) => {
      const table = self.table(Repositories);
      return {
        apply: ({ input, ...key }, ctx) =>
          self.tx(async (tx) => {
            const names = (await tx.get(table, key))?.names ?? [];
            const next = edit(names, input);
            if (next.names !== names) {
              if (next.names.length)
                tx.put(table, { ...key, names: next.names });
              else tx.delete(table, key);
            }
            return next;
          }, ctx),
        forgetSession: ({ session }, ctx) =>
          self.tx(async (tx) => {
            tx.deleteWhere(table, (row) => eq(row.session, session));
            return null;
          }, ctx),
        forgetOwner: ({ owner }, ctx) =>
          self.tx(async (tx) => {
            tx.deleteWhere(table, (row) => eq(row.owner, owner));
            return null;
          }, ctx),
      };
    },
    { untraced: true },
  );
}
