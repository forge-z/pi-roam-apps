import { channel } from "node:diagnostics_channel";
import {
  contribute,
  ThingsList,
  type SessionId,
  untilAborted,
  type Ctx,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import {
  callerKey,
  OwnerAccess,
  Things,
} from "@earendil-works/pi-roam/v1/server";
import { withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { randomUUID } from "node:crypto";
import {
  defineFacet,
  BACKGROUND_CONTEXT as recovery,
  eq,
  query,
  str,
  obj,
  method,
  lit,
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
import {
  Availability,
  Account,
  Logins,
  metadata,
  type Item,
} from "./contract.ts";
import { fillCurrent } from "./fill.ts";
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
// One expiring capability per owner, session and HTTPS origin. No vault handles in grants.
const scope = { person: str(), session: str(), origin: str() };
const binding = { id: str(), revision: str(), url: str(), shape: str() };
const Grants = plugin.table("browser-grants", {
  version: 1,
  columns: { ...scope, ...binding, expires: str(), nonce: str() },
  key: ["person", "session", "origin"],
});
// Keep the original table and single-origin Vault entries readable without migration.
const Sites = plugin.table("login-websites", {
  version: 1,
  columns: { person: str(), id: str(), urls: str() },
  key: ["person", "id"],
});
function extra(record: { urls: string } | undefined): string[] {
  return record ? JSON.parse(record.urls) : [];
}
function matches(url: string, urls: readonly string[], origin: string) {
  return [url, ...urls].some((value) => new URL(value).origin === origin);
}
function sealedFor(
  item: { origin?: string; origins?: string[] },
  origin: string,
) {
  return (
    item.origin === origin ||
    (Array.isArray(item.origins) && item.origins.includes(origin))
  );
}
const Staged = plugin.table("staged", {
  version: 1,
  columns: { person: str(), handle: str() },
  key: ["person", "handle"],
});
export const Index = plugin.local("index", {
  version: 5,
  params: {},
  members: {
    stage: method(obj({ person: str(), handle: str() }), str()),
    grant: method(obj({ ...scope, ...binding, days: lit(30) }), str()),
    revoke: method(obj(scope), str()),
    permit: method(obj(scope), obj({ url: str(), shape: str(), nonce: str() })),
    authorized: method(obj({ ...scope, nonce: str() }), str()),
    list: method(obj({ person: str() }), arr(obj(metadata))),
    matching: method(
      obj({ person: str(), id: str(), revision: str(), origin: str() }),
      str(),
    ),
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
    if (
      !url.username &&
      !url.password &&
      !url.hostname.includes("*") &&
      url.href.length <= 2048
    )
      return url.href;
  } catch {}
}
export default defineFacet((host) => {
  // A live writer pins its fresh, never-reused Secrets token. Correctness
  // doesn't depend on the pin: publishing must consume Staged atomically,
  // so a late commit cannot resurrect a token already claimed for removal.
  thingServer(host, Availability, { implement: () => ({}) });
  const writing = new Set<string>();
  // Only publish the server adapter. Never publish raw values or vault handles.
  contribute(host, plugin.id("browser"), (self) => {
    const index = self.get(Index, {}),
      vault = self.get(Secrets, {}),
      seed = self.get(OneThing, { kind: Logins.name }).thing;
    type Page = Ctx<PiRoamPrincipal>;
    async function owner(ctx: Page) {
      const who = ctx.principal;
      if (
        who?.kind !== "person" ||
        !(await ctx.get(OwnerAccess, { callerKey: callerKey(who) })).owner.value
      )
        throw Error("Owner required");
      return who.person;
    }
    // The owner vault is global; every Browser use must identify its actual session.
    async function available(ctx: Page, session: SessionId) {
      if (!session) return false;
      try {
        const list = await ctx.get(ThingsList, {
          workspace: session,
          kind: Availability.name,
          from: "",
        });
        const watch = await list.list.watch(ctx);
        const allowed = watch.value.rows.some(
          (r) => r.available && r.letIn && !r.hidden && !r.blocked,
        );
        await watch.stop();
        return allowed && !ctx.abortSignal?.aborted;
      } catch {
        return false;
      }
    }
    const last = new Map<string, number>();
    const adapter = {
      grantDays: 30,
      async grant(
        ctx: Page,
        session: SessionId,
        choice: {
          days: 30;
          origin: string;
          id: string;
          revision: string;
          url: string;
          shape: string;
        },
      ) {
        const person = await owner(ctx);
        const { origin, id, revision, url, shape } = choice;
        if (
          choice.days !== 30 ||
          !(await available(ctx, session)) ||
          website(url) !== url ||
          new URL(url).origin !== origin ||
          !shape ||
          shape.length > 4096
        )
          return false;
        return (
          (await index.grant(
            {
              person,
              session,
              origin,
              id,
              revision,
              url,
              shape,
              days: choice.days,
            },
            ctx,
          )) === "ok"
        );
      },
      async revoke(ctx: Page, session: string, origin: string) {
        const person = await owner(ctx);
        await index.revoke({ person, session, origin }, ctx);
      },
      async allowed(ctx: Page, session: SessionId, origin: string) {
        const person = await owner(ctx);
        if (!(await available(ctx, session))) return false;
        return !!(await index.permit({ person, session, origin }, ctx)).nonce;
      },
      async submit(
        ctx: Page,
        origin: string,
        url: string,
        use: (
          shape: string,
          username: string,
          password: string,
          valid: () => Promise<boolean>,
        ) => Promise<boolean>,
      ) {
        const caller = ctx.principal,
          thing = seed.value;
        if (
          caller?.kind !== "worker" ||
          !thing ||
          website(url) !== url ||
          new URL(url).origin !== origin
        )
          return false;
        const person = await (await ctx.get(Things, {})).owner({}, ctx);
        const key = { person, session: caller.session, origin };
        const permit = await index.permit(key, ctx);
        if (!permit.nonce || permit.url !== url) return false;
        const check = async () =>
          (await available(ctx, caller.session))
            ? index.authorized({ ...key, nonce: permit.nonce }, ctx)
            : "";
        const token = await check();
        if (!token) return false;
        const bucket = JSON.stringify(key),
          now = Date.now();
        for (const [key, expires] of last) if (expires <= now) last.delete(key);
        if (last.has(bucket)) return false;
        last.set(bucket, now + 60000);
        return withSecret(
          vault,
          { thing, token },
          async (bytes) => {
            const item = JSON.parse(new TextDecoder().decode(bytes));
            if (
              !sealedFor(item, origin) ||
              typeof item.username !== "string" ||
              typeof item.password !== "string"
            )
              return false;
            const valid = async () =>
              !ctx.abortSignal?.aborted && (await check()) === token;
            return (
              (await valid()) &&
              (await use(permit.shape, item.username, item.password, valid))
            );
          },
          ctx,
        );
      },
      async choices(ctx: Page, origin: string, session: SessionId) {
        const person = await owner(ctx);
        if (!(await available(ctx, session))) return [];
        return (await index.list({ person }, ctx))
          .filter((row) => matches(row.url, row.websites ?? [], origin))
          .map(({ name, id, revision }) => ({ name, id, revision }));
      },
      async fill(
        ctx: Page,
        choice: { origin: string; id: string; revision: string },
        apply: (username: string, password: string) => Promise<boolean>,
        session: SessionId,
      ) {
        const person = await owner(ctx),
          thing = seed.value;
        const { origin, id, revision } = choice;
        if (!thing || !origin.startsWith("https://")) return false;
        return fillCurrent(
          async () =>
            (await available(ctx, session))
              ? index.matching({ person, origin, id, revision }, ctx)
              : "",
          (token, deliver) => withSecret(vault, { thing, token }, deliver, ctx),
          async (bytes) => {
            const item = JSON.parse(new TextDecoder().decode(bytes));
            if (
              !sealedFor(item, origin) ||
              typeof item.username !== "string" ||
              typeof item.password !== "string"
            )
              return false;
            ctx.abortSignal?.throwIfAborted();
            return apply(item.username, item.password);
          },
        );
      },
    };
    self.onLive(async (ctx) => {
      const bus = channel("forge.logins.browser.v1");
      const offer = (request: unknown) => {
        if (Array.isArray(request)) request.push(adapter);
      };
      bus.subscribe(offer);
      try {
        await untilAborted(ctx);
      } finally {
        bus.unsubscribe(offer);
      }
    });
  });
  thingServer(host, Logins, { implement: () => ({}) });
  host.serve(
    Index,
    (_, self) => {
      const rows = self.table(Rows),
        staged = self.table(Staged),
        pending = self.table(Pending),
        sites = self.table(Sites),
        grants = self.table(Grants);

      return {
        grant: (
          { person, session, origin, id, revision, url, shape, days },
          ctx,
        ) =>
          self.tx(async (tx) => {
            const row = await tx.get(rows, { person, id });
            if (
              !row ||
              row.revision !== revision ||
              !matches(
                row.url,
                extra(await tx.get(sites, { person, id })),
                origin,
              )
            )
              return stale;
            tx.put(grants, {
              person,
              session,
              origin,
              id,
              revision,
              url,
              shape,
              nonce: randomUUID(),
              expires: String(Date.now() + days * 86400000),
            });
            return "ok";
          }, ctx),
        revoke: (key, ctx) =>
          self.tx(async (tx) => {
            tx.delete(grants, key);
            return "ok";
          }, ctx),
        permit: (key, ctx) =>
          self.tx(async (tx) => {
            const grant = await tx.get(grants, key);
            const row =
              grant &&
              (await tx.get(rows, { person: key.person, id: grant.id }));
            return grant &&
              row?.revision === grant.revision &&
              Number(grant.expires) > Date.now()
              ? { url: grant.url, shape: grant.shape, nonce: grant.nonce }
              : { url: "", shape: "", nonce: "" };
          }, ctx),
        authorized: ({ nonce, ...key }, ctx) =>
          self.tx(async (tx) => {
            const grant = await tx.get(grants, key);
            if (
              !grant ||
              grant.nonce !== nonce ||
              !(Number(grant.expires) > Date.now())
            )
              return "";
            const row = await tx.get(rows, {
              person: key.person,
              id: grant.id,
            });
            return row?.revision === grant.revision &&
              matches(
                row.url,
                extra(
                  await tx.get(sites, { person: key.person, id: grant.id }),
                ),
                key.origin,
              )
              ? row.handle
              : "";
          }, ctx),
        list: ({ person }, ctx) =>
          self.tx(async (tx) => {
            const list: Item[] = [];
            for await (const { id, name, url, revision } of tx.rows(
              rows,
              query(Rows).where((r) => eq(r.person, person)),
            )) {
              const websites = extra(await tx.get(sites, { person, id }));
              list.push({
                id,
                name,
                url,
                revision,
                ...(websites.length ? { websites } : {}),
              });
            }
            return list.sort((a, b) => a.name.localeCompare(b.name));
          }, ctx),
        matching: ({ person, id, revision, origin }, ctx) =>
          self.tx(async (tx) => {
            const row = await tx.get(rows, { person, id });
            return row &&
              row.revision === revision &&
              matches(
                row.url,
                extra(await tx.get(sites, { person, id })),
                origin,
              )
              ? row.handle
              : "";
          }, ctx),
        stage: (row, ctx) =>
          self.tx(async (tx) => {
            tx.put(staged, row);
            return "ok";
          }, ctx),
        pending: ({ person }, ctx) =>
          self.tx(async (tx) => {
            const candidates = new Set<string>();
            for await (const row of tx.rows(
              pending,
              query(Pending).where((r) => eq(r.person, person)),
            ))
              candidates.add(row.handle);
            for await (const row of tx.rows(
              staged,
              query(Staged).where((r) => eq(r.person, person)),
            )) {
              if (writing.has(row.handle)) continue;
              tx.delete(staged, row);
              tx.put(pending, row);
              candidates.add(row.handle);
            }
            const safe: string[] = [];
            for (const handle of candidates) {
              if (writing.has(handle)) continue;
              if (
                (
                  await tx.page(
                    rows,
                    query(Rows).where((r) => eq(r.handle, handle)),
                    1,
                  )
                ).items.length
              )
                continue;
              safe.push(handle);
            }
            return safe;
          }, ctx),
        forget: (row, ctx) =>
          self.tx(async (tx) => {
            tx.delete(pending, row);
            return "ok";
          }, ctx),
        change: ({ person, id, revision, next, handle }, ctx) =>
          self.tx(async (tx) => {
            const old = await tx.get(rows, { person, id });
            if (
              old ? old.revision !== revision : !!revision || !next || !handle
            ) {
              return stale;
            }
            if (handle) {
              if (!(await tx.get(staged, { person, handle }))) return stale;
              tx.delete(staged, { person, handle });
            }
            if (next && !handle && next.url !== old?.url)
              return "Enter both credentials when changing the URL.";
            const oldSites = await tx.get(sites, { person, id });
            const websites = next?.websites ?? [];
            if (
              next &&
              !handle &&
              websites.some(
                (site) =>
                  !matches(next.url, extra(oldSites), new URL(site).origin),
              )
            )
              return "Enter both credentials to allow another website.";
            if (websites.length) {
              const urls = JSON.stringify(websites);
              if (oldSites) tx.update(sites, { person, id }, { urls });
              else tx.put(sites, { person, id, urls });
            } else if (oldSites) tx.delete(sites, { person, id });
            if (old)
              for await (const grant of tx.rows(
                grants,
                query(Grants).where((r) => eq(r.person, person)),
              ))
                if (grant.id === id)
                  tx.delete(grants, {
                    person,
                    session: grant.session,
                    origin: grant.origin,
                  });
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
            else
              tx.put(rows, {
                id,
                name: next.name,
                url: next.url,
                revision: next.revision,
                person,
                handle,
              });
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
      async function cleanup() {
        const thing = seed.value;
        if (!thing) return false;
        let complete = true;
        for (const handle of await index.pending({ person }, recovery)) {
          try {
            await vault.remove({ thing, token: handle }, recovery);
            await index.forget({ person, handle }, recovery);
          } catch {
            complete = false;
          }
        }
        return complete;
      }
      async function stage(handle: string) {
        writing.add(handle);
        try {
          await index.stage({ person, handle }, recovery);
        } catch (error) {
          // No publication was submitted. Only here is direct compensation safe.
          const thing = seed.value;
          if (thing)
            await vault
              .remove({ thing, token: handle }, recovery)
              .catch(() => {});
          throw error;
        }
      }
      async function change(
        key: Pick<Item, "id" | "revision">,
        next: Item | undefined,
        handle: string,
        ctx: Context,
      ) {
        const { id, revision } = key;
        let complete = false;
        let result: string;
        try {
          if (handle) await stage(handle);
          result = await index.change(
            { person, id, revision, next, handle },
            ctx,
          );
        } finally {
          writing.delete(handle);
          complete = await cleanup().catch(() => false);
        }
        return complete || result !== "ok"
          ? result
          : "Index updated. Vault cleanup pending. Refresh to retry.";
      }
      return {
        list: async (_, ctx) => {
          await cleanup().catch(() => {});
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
          const websites: string[] = [];
          for (const raw of input.websites ?? []) {
            const site = website(raw.trim());
            if (!site)
              return "Every website must be an HTTPS URL without credentials, query or fragment.";
            if (site === url || websites.includes(site))
              return "Remove duplicate website addresses.";
            websites.push(site);
          }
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
                  origins: [
                    ...new Set(websites.map((site) => new URL(site).origin)),
                  ],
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
              { id, name, url, websites, revision: randomUUID() },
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
