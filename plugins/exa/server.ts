import {
  defineFacet,
  eq,
  queries,
  query,
  obj,
  str,
  method,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { Panel, panel } from "./contract.ts";
import { exa } from "./plugin.ts";
import { run } from "./core.ts";
// Store only the opaque vault handle, never search history or credentials.
const fields = { token: str(), person: str(), workspace: str() };
const Rows = exa.table("connections", {
  version: 1,
  columns: { panel, ...fields },
  key: ["panel"],
});
const Store = exa.local("store", {
  version: 1,
  params: {},
  members: {
    rows: queries(obj(fields), { one: obj({ panel }) }),
    lookup: method(obj({ panel }), obj(fields)),
    swap: method(obj({ panel, ...fields, expected: str() }), str()),
  },
});
const empty = { person: "", workspace: "", token: "" };
export default defineFacet((host) => {
  host.serve(Store, (_, self) => {
    const rows = self.table(Rows);
    return {
      rows: self.queries(
        rows,
        {
          map: ({ token, person, workspace }) => ({ token, person, workspace }),
          reads: ["token", "person", "workspace"],
        },
        { one: ({ panel }) => query(Rows).where((r) => eq(r.panel, panel)) },
      ),
      lookup: ({ panel }, ctx) =>
        self.tx(async (tx) => {
          const row = await tx.get(rows, { panel });
          return row
            ? { token: row.token, person: row.person, workspace: row.workspace }
            : empty;
        }, ctx),
      swap: ({ panel, expected, ...next }, ctx) =>
        self.tx(async (tx) => {
          const old = await tx.get(rows, { panel });
          if ((old?.token ?? "") !== expected) return "changed";
          if (!next.token) tx.delete(rows, { panel });
          else if (old) tx.update(rows, { panel }, next);
          else tx.put(rows, { panel, ...next });
          return "ok";
        }, ctx),
    };
  });
  thingServer(host, Panel, {
    implement: ({ self, thing, caller, workspace }) => {
      const store = self.get(Store, {}),
        vault = self.get(Secrets, {});
      return {
        connected: () =>
          self.derive(
            [self.liveQuery(store.rows.one, { panel: thing }, { first: 1 })],
            ([{ rows }]) => !!rows.length,
          ),
        connect: async ({ key }, ctx) => {
          if (caller.kind !== "person") return "Connect from the panel";
          const old = await store.lookup({ panel: thing }, ctx);
          if (old.token && old.person !== caller.person)
            return "Only the connected person can change this key";
          if (key && !/^[-a-zA-Z0-9._:]{12,512}$/.test(key))
            return "Invalid API key format";
          const value = new TextEncoder().encode(key);
          try {
            const token = key ? await vault.put({ thing, value }, ctx) : "";
            const status = await store.swap(
              {
                panel: thing,
                expected: old.token,
                token,
                person: caller.person,
                workspace,
              },
              ctx,
            );
            const discard = status === "ok" ? old.token : token;
            if (discard) await vault.remove({ thing, token: discard }, ctx);
            return status;
          } catch {
            return "Vault unavailable";
          } finally {
            value.fill(0);
          }
        },
        call: async (input, ctx) => {
          try {
            const link = await store.lookup({ panel: thing }, ctx);
            if (!link.token)
              return {
                status: "Connect an Exa key in the panel first",
                json: "",
              };
            if (
              link.workspace !== workspace ||
              !(
                (caller.kind === "person" && caller.person === link.person) ||
                (caller.kind === "agent" &&
                  String(caller.session) === link.workspace)
              )
            )
              return { status: "Access denied", json: "" };
            return await withSecret(
              vault,
              { thing, token: link.token },
              (bytes) =>
                run(
                  input,
                  new TextDecoder().decode(bytes),
                  caller.kind === "person",
                  fetch,
                  ctx.abortSignal,
                ),
              ctx,
            );
          } catch {
            return { status: "Connection unavailable", json: "" };
          }
        },
      };
    },
    deleted: async (thing, ctx) => {
      const store = await ctx.get(Store, {});
      const old = await store.lookup({ panel: thing }, ctx);
      if (old.token)
        await store.swap({ panel: thing, ...empty, expected: old.token }, ctx);
      await (await ctx.get(Secrets, {})).keepOnly({ thing }, ctx);
    },
  });
});
