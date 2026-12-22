import { randomUUID } from "node:crypto";
import {
  defineFacet,
  eq,
  query,
  str,
  obj,
  method,
  arr,
  opt,
  type Context,
} from "@earendil-works/pi-roam/v1";
import {
  admitOwner,
  OneThing,
  thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { Account, Logins, metadata, type Item } from "./contract.ts";
import { loginsPlugin as plugin } from "./plugin.ts";

const Rows = plugin.table("logins", {
  version: 1,
  columns: {
    person: str(),
    id: str(),
    revision: str(),
    url: str(),
    name: str(),
    handle: str(),
  },
  key: ["person", "id"],
});
// Remember replaced handles until the vault confirms removal, even after a restart.
const Pending = plugin.table("cleanup", {
  version: 1,
  columns: { person: str(), handle: str() },
  key: ["person", "handle"],
});
const Index = plugin.local("index", {
  version: 1,
  params: {},
  members: {
    list: method(obj({ person: str() }), arr(obj(metadata))),
    pending: method(obj({ person: str() }), arr(str())),
    forget: method(obj({ person: str(), handle: str() }), str()),
    change: method(
      obj({
        person: str(),
        id: str(),
        revision: str(),
        next: opt(obj(metadata)),
        handle: str(),
      }),
      str(),
    ),
  },
});
const stale = "This login changed. Refresh and try again.";
function website(input: string) {
  if (/[\u0000-\u0020\\?#]/.test(input) || !/^https:\/\/[^/]/i.test(input))
    return;
  try {
    const url = new URL(input);
    if (!url.username && !url.password && url.href.length <= 2048)
      return url.href;
  } catch {}
}
export default defineFacet((host) => {
  thingServer(host, Logins, { implement: () => ({}) });
  host.serve(
    Index,
    (_, self) => {
      const rows = self.table(Rows),
        pending = self.table(Pending);

      return {
        list: ({ person }, ctx) =>
          self.tx(async (tx) => {
            const list: Item[] = [];
            for await (const { id, name, url, revision } of tx.rows(
              rows,
              query(Rows).where((r) => eq(r.person, person)),
            ))
              list.push({ id, name, url, revision });
            return list.sort((a, b) => a.name.localeCompare(b.name));
          }, ctx),
        pending: ({ person }, ctx) =>
          self.tx(async (tx) => {
            const found: string[] = [];
            for await (const row of tx.rows(
              pending,
              query(Pending).where((r) => eq(r.person, person)),
            ))
              found.push(row.handle);
            return found;
          }, ctx),
        forget: ({ person, handle }, ctx) =>
          self.tx(async (tx) => {
            tx.delete(pending, { person, handle });
            return "ok";
          }, ctx),
        change: ({ person, id, revision, next, handle }, ctx) =>
          self.tx(async (tx) => {
            const old = await tx.get(rows, { person, id });
            if (
              old ? old.revision !== revision : !!revision || !next || !handle
            ) {
              if (handle) tx.put(pending, { person, handle });
              return stale;
            }
            if (next && !handle && next.url !== old?.url)
              return "Enter both credentials when changing the URL.";
            if (old && (!next || handle))
              tx.put(pending, { person, handle: old.handle });
            if (!next) tx.delete(rows, { person, id });
            else if (old)
              tx.update(
                rows,
                { person, id },
                {
                  name: next.name,
                  url: next.url,
                  revision: next.revision,
                  handle: handle || old.handle,
                },
              );
            else tx.put(rows, { ...next, person, handle });
            return "ok";
          }, ctx),
      };
    },
    { untraced: true },
  );
  host.serve(
    Account,
    (_, principal, _admitted, self) => {
      if (principal.kind !== "person") throw Error("Owner required");
      const person = principal.person;
      const seed = self.get(OneThing, { kind: Logins.name }).thing;
      const vault = self.get(Secrets, {});
      const index = self.get(Index, {});
      async function cleanup(ctx: Context) {
        const thing = seed.value;
        if (!thing) throw Error("Not ready");
        const handles = await index.pending({ person }, ctx);
        for (const handle of handles) {
          await vault.remove({ thing, token: handle }, ctx);
          await index.forget({ person, handle }, ctx);
        }
      }
      async function change(
        key: Pick<Item, "id" | "revision">,
        next: Item | undefined,
        handle: string,
        ctx: Context,
      ) {
        const { id, revision } = key;
        const result = await index.change(
          { person, id, revision, next, handle },
          ctx,
        );
        try {
          await cleanup(ctx);
        } catch {
          return "Vault cleanup pending. Refresh to retry.";
        }
        return result;
      }
      return {
        list: async (_, ctx) => {
          await cleanup(ctx);
          return index.list({ person }, ctx);
        },
        save: async (input, ctx) => {
          const thing = seed.value;
          if (!thing) return "Logins not ready.";
          const name = input.name.trim(),
            url = website(input.url.trim()),
            username = input.username.trim(),
            password = input.password;
          if (!name || /[\x00-\x1f]/.test(name)) return "Enter a name.";
          if (!url)
            return "Use an HTTPS URL without credentials, query or fragment.";
          if (!!input.id !== !!input.revision) return stale;
          if ((!input.id || username || password) && (!username || !password))
            return "Enter both username and password.";
          const id = input.id || randomUUID();
          let handle = "";
          try {
            if (username && password) {
              const value = new TextEncoder().encode(
                JSON.stringify({
                  username,
                  password,
                  origin: new URL(url).origin,
                }),
              );
              try {
                handle = await vault.put({ thing, value }, ctx);
              } finally {
                value.fill(0);
              }
            }
            return await change(
              { id, revision: input.revision },
              { id, name, url, revision: randomUUID() },
              handle,
              ctx,
            );
          } catch {
            return "Save interrupted. Refresh before retrying.";
          }
        },
        remove: async (key, ctx) => {
          if (!key.id || !key.revision) return stale;
          try {
            return await change(key, undefined, "", ctx);
          } catch {
            return "Removal interrupted. Refresh before retrying.";
          }
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
});
