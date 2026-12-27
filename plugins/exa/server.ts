import { Selected, serveSelection, privateOwner } from "./private.ts";
import { constant, allow, deny } from "@earendil-works/pi-roam/v1";
import { contribute } from "@earendil-works/pi-roam/v1";
import {
  ServerRuntime,
  admitOwner,
  Http,
  PublicAddresses,
} from "@earendil-works/pi-roam/v1/server";
import {
  initial,
  ingest,
  notifier,
  receiver,
  verify,
  managed,
  hookPath,
  type Feed,
  type Event,
} from "./monitor.ts";
import {
  defineFacet,
  type WorkspaceId,
  BACKGROUND_CONTEXT as recovery,
  arr,
  eq,
  queries,
  query,
  obj,
  str,
  method,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { Destination, Panel, panel, Research } from "./contract.ts";
import { exa, Availability, available } from "./plugin.ts";
import { run } from "./core.ts";
// Connections and managed monitors store opaque handles, never credentials.
const fields = { token: str(), person: str(), workspace: str() };
const Rows = exa.table("connections", {
  version: 1,
  columns: { panel, ...fields },
  key: ["panel"],
});
const Hooks = exa.table("monitors", {
  version: 1,
  columns: { id: str(), panel, secret: str(), data: str() },
  key: ["id"],
});
const Usage = exa.table("usage", {
  version: 1,
  columns: { panel, data: str() },
  key: ["panel"],
});
const scoped = { panel, token: str() };
const Staged = exa.table("staged", {
  version: 1,
  columns: { panel, handle: str() },
  key: ["panel", "handle"],
});
const Pending = exa.table("cleanup", {
  version: 1,
  columns: { panel, handle: str() },
  key: ["panel", "handle"],
});
const Store = exa.local("store", {
  version: 2,
  params: {},
  members: {
    stage: method(obj({ panel, handle: str() }), str()),
    pending: method(obj({ panel }), arr(str())),
    forget: method(obj({ panel, handle: str() }), str()),
    enroll: method(
      obj({ ...scoped, id: str(), secret: str(), data: str() }),
      str(),
    ),
    hook: method(obj({ id: str() }), obj({ panel: str(), secret: str() })),
    receive: method(obj({ id: str(), secret: str(), json: str() }), str()),
    feed: method(obj({ ...scoped, id: str(), alerts: str() }), str()),
    spend: method(obj({ ...scoped, amount: str() }), str()),
    rows: queries(obj(fields), { one: obj({ panel }) }),
    lookup: method(obj({ panel }), obj(fields)),
    retire: method(obj({ panel }), str()),
    swap: method(obj({ panel, ...fields, expected: str() }), str()),
  },
});
const empty = { person: "", workspace: "", token: "" };
export default defineFacet((host) => {
  // A live writer pins its fresh, never-reused Secrets token. Correctness
  // doesn't depend on the pin: publishing must consume Staged atomically,
  // so a late commit cannot resurrect a token already claimed for removal.
  const writing = new Set<string>();
  thingServer(host, Availability, { implement: () => ({}) });
  serveSelection(host);
  host.serve(
    Destination,
    ({ session }, who, _, self) => {
      const selected = self.registry(Selected),
        store = self.get(Store, {});
      return {
        resolve: async (_input, ctx) => {
          const thing = selected.value;
          if (
            !thing ||
            who.kind !== "person" ||
            who.person !== (await privateOwner(ctx, session))
          )
            return {};
          const link = await store.lookup({ panel: thing }, ctx);
          if (
            !link.token ||
            link.person !== who.person ||
            selected.value !== thing ||
            link.workspace === session ||
            !(await available(link.workspace as WorkspaceId, ctx))
          )
            return {};
          return {
            target: { thing, workspace: link.workspace as typeof session },
          };
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
  host.serve(
    Research,
    (_params, _principal, _admitted, self) => {
      const selected = self.registry(Selected),
        runtime = self.registry(ServerRuntime),
        store = self.get(Store, {}),
        vault = self.get(Secrets, {});
      return {
        configured: self.derive([selected], ([id]) => !!id),
        call: async (input, ctx) => {
          const refuse = (status: string) => ({ status, json: "" });
          try {
            const thing = selected.value;
            if (!thing) return refuse("Connect an Exa key in the panel first");
            if (
              !["search", "getContents", "answer", "findSimilar"].includes(
                input.operation,
              )
            )
              return refuse("Use the original Exa panel for this operation");
            const link = await store.lookup({ panel: thing }, ctx);
            // Check both ends. The requesting worker has no grants in the source chat.
            const permitted = async () =>
              link.person === (await privateOwner(ctx)) &&
              runtime.value.host.root(
                (root) => available(link.workspace as WorkspaceId, root),
                ctx,
              );
            if (!link.token || !(await permitted()))
              return refuse("Private owner session required");
            const response = await withSecret(
              vault,
              { thing, token: link.token },
              async (bytes) => {
                if (
                  selected.value !== thing ||
                  (await store.lookup({ panel: thing }, ctx)).token !==
                    link.token ||
                  !(await permitted())
                )
                  return refuse("Connection changed");
                return run(
                  input,
                  new TextDecoder().decode(bytes),
                  false,
                  fetch,
                  ctx.abortSignal,
                );
              },
              ctx,
            );
            const amount =
              response.json && JSON.parse(response.json)?.costDollars?.total;
            if (
              typeof amount === "number" &&
              Number.isFinite(amount) &&
              amount >= 0
            )
              await store
                .spend(
                  { panel: thing, token: link.token, amount: String(amount) },
                  ctx,
                )
                .catch(() => {});
            if (selected.value !== thing || !(await permitted()))
              return refuse("Access changed");
            return response;
          } catch {
            return refuse("Connection unavailable");
          }
        },
      };
    },
    {
      admit: (_, who) =>
        constant(who.kind === "worker" ? allow({}) : deny("Workers only")),
      untraced: true,
    },
  );
  contribute(host, exa.id("delivery"), (self) => {
    const store = self.get(Store, {}),
      vault = self.get(Secrets, {}),
      receive = receiver();
    self.contribute(Http, {
      routes: {
        [`POST ${hookPath}`]: {
          crossSite: true,
          handler: (req, ctx) =>
            receive(req, async (event, raw, sig) => {
              const id = event.monitor,
                hook = await store.hook({ id }, ctx);
              if (!hook.secret) return false;
              const thing =
                hook.panel as import("@earendil-works/pi-roam/v1").IdOf<
                  typeof Panel
                >;
              if (
                !(await withSecret(
                  vault,
                  { thing, token: hook.secret },
                  (bytes) => verify(raw, sig, bytes),
                  ctx,
                ))
              )
                return false;
              const result = await store.receive(
                { id, secret: hook.secret, json: JSON.stringify(event) },
                ctx,
              );
              if (result) {
                const { person, workspace, target, count, failed } =
                  JSON.parse(result);
                const tg = notifier(workspace, person);
                if (
                  tg &&
                  tg.target === target &&
                  (await available(workspace, ctx))
                )
                  void tg.send(count, failed).catch(() => {});
              }
              return true;
            }),
        },
      },
    });
  });
  host.serve(
    Store,
    (_, self) => {
      const rows = self.table(Rows),
        hooks = self.table(Hooks),
        usage = self.table(Usage),
        staged = self.table(Staged),
        pending = self.table(Pending);
      const byPanel = (id: string) =>
        query(Hooks).where((r) =>
          eq(
            r.panel,
            id as import("@earendil-works/pi-roam/v1").IdOf<typeof Panel>,
          ),
        );
      return {
        stage: (row, ctx) =>
          self.tx(async (tx) => {
            tx.put(staged, row);
            return "ok";
          }, ctx),
        pending: ({ panel }, ctx) =>
          self.tx(async (tx) => {
            const candidates = new Set<string>();
            for await (const row of tx.rows(
              pending,
              query(Pending).where((r) => eq(r.panel, panel)),
            ))
              candidates.add(row.handle);
            for await (const row of tx.rows(
              staged,
              query(Staged).where((r) => eq(r.panel, panel)),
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
                    query(Rows).where((r) => eq(r.token, handle)),
                    1,
                  )
                ).items.length
              )
                continue;
              if (
                (
                  await tx.page(
                    hooks,
                    query(Hooks).where((r) => eq(r.secret, handle)),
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
        enroll: ({ panel, token, id, secret, data }, ctx) =>
          self.tx(async (tx) => {
            if (
              (await tx.get(rows, { panel }))?.token !== token ||
              (await tx.get(hooks, { id }))
            )
              return "changed";
            if (!(await tx.get(staged, { panel, handle: secret })))
              return "changed";
            tx.delete(staged, { panel, handle: secret });
            tx.put(hooks, { id, panel, secret, data });
            return "ok";
          }, ctx),
        hook: ({ id }, ctx) =>
          self.tx(async (tx) => {
            const row = await tx.get(hooks, { id });
            return { panel: row?.panel ?? "", secret: row?.secret ?? "" };
          }, ctx),
        receive: ({ id, secret, json }, ctx) =>
          self.tx(async (tx) => {
            const row = await tx.get(hooks, { id });
            if (!row || row.secret !== secret) return "";
            const feed: Feed = JSON.parse(row.data),
              event: Event = JSON.parse(json);
            const hit = ingest(feed, event);
            const data = JSON.stringify(feed);
            if (data !== row.data) tx.update(hooks, { id }, { data });
            if (!hit || !feed.target || (!hit.count && hit.status !== "failed"))
              return "";
            const link = await tx.get(rows, { panel: row.panel });
            return link
              ? JSON.stringify({
                  person: link.person,
                  workspace: link.workspace,
                  target: feed.target,
                  count: hit.count,
                  failed: hit.status === "failed",
                })
              : "";
          }, ctx),
        feed: ({ panel, token, id, alerts }, ctx) =>
          self.tx(async (tx) => {
            if ((await tx.get(rows, { panel }))?.token !== token) return "";
            const monitors = [];
            for await (const row of tx.rows(hooks, byPanel(panel))) {
              if (id && row.id !== id) continue;
              const feed: Feed = JSON.parse(row.data);
              if (id && alerts !== "keep") {
                feed.target = alerts;
                tx.update(hooks, { id }, { data: JSON.stringify(feed) });
              }
              const { seen, target, runs, ...info } = feed;
              monitors.push({
                ...info,
                telegram: !!target,
                last: runs[0]?.at,
                runs: id ? runs : undefined,
              });
            }
            return JSON.stringify({
              monitors,
              usage: JSON.parse(
                (await tx.get(usage, { panel }))?.data ?? "null",
              ),
            });
          }, ctx),
        spend: ({ panel, token, amount }, ctx) =>
          self.tx(async (tx) => {
            if ((await tx.get(rows, { panel }))?.token !== token) return "";
            const current = await tx.get(usage, { panel });
            const value = JSON.parse(current?.data ?? '{"calls":0,"usd":0}');
            value.calls++;
            value.usd += Number(amount);
            const data = JSON.stringify(value);
            if (current) tx.update(usage, { panel }, { data });
            else tx.put(usage, { panel, data });
            return "ok";
          }, ctx),
        rows: self.queries(
          rows,
          {
            map: ({ token, person, workspace }) => ({
              token,
              person,
              workspace,
            }),
            reads: ["token", "person", "workspace"],
          },
          { one: ({ panel }) => query(Rows).where((r) => eq(r.panel, panel)) },
        ),
        lookup: ({ panel }, ctx) =>
          self.tx(async (tx) => {
            const row = await tx.get(rows, { panel });
            return row
              ? {
                  token: row.token,
                  person: row.person,
                  workspace: row.workspace,
                }
              : empty;
          }, ctx),
        // Pi Secrets owns retirement of the deleted thing's bindings.
        retire: ({ panel }, ctx) =>
          self.tx(async (tx) => {
            tx.delete(rows, { panel });
            tx.delete(usage, { panel });
            tx.deleteWhere(hooks, (r) => eq(r.panel, panel));
            tx.deleteWhere(staged, (r) => eq(r.panel, panel));
            tx.deleteWhere(pending, (r) => eq(r.panel, panel));
            return "ok";
          }, ctx),
        swap: ({ panel, expected, ...next }, ctx) =>
          self.tx(async (tx) => {
            const old = await tx.get(rows, { panel });
            if ((old?.token ?? "") !== expected) return "changed";
            if (next.token) {
              const key = { panel, handle: next.token };
              if (!(await tx.get(staged, key))) return "changed";
              tx.delete(staged, key);
            }
            if (old) {
              for await (const row of tx.rows(hooks, byPanel(panel))) {
                tx.put(pending, { panel, handle: row.secret });
                tx.delete(hooks, { id: row.id });
              }
              tx.put(pending, { panel, handle: old.token });
              tx.delete(usage, { panel });
            }
            if (!next.token) tx.delete(rows, { panel });
            else if (old) tx.update(rows, { panel }, next);
            else tx.put(rows, { panel, ...next });
            return "ok";
          }, ctx),
      };
    },
    { untraced: true },
  );
  thingServer(host, Panel, {
    implement: ({ self, thing, caller, workspace }) => {
      const addresses = self.registry(PublicAddresses);
      const store = self.get(Store, {}),
        vault = self.get(Secrets, {});
      async function cleanup() {
        for (const handle of await store.pending({ panel: thing }, recovery)) {
          try {
            await vault.remove({ thing, token: handle }, recovery);
            await store.forget({ panel: thing, handle }, recovery);
          } catch {
            /* Keep this row; other removals can still succeed. */
          }
        }
      }
      async function stage(handle: string) {
        writing.add(handle);
        try {
          await store.stage({ panel: thing, handle }, recovery);
        } catch (error) {
          // No publication was submitted. Only here is direct compensation safe.
          await vault
            .remove({ thing, token: handle }, recovery)
            .catch(() => {});
          throw error;
        }
      }
      return {
        connected: () =>
          self.derive(
            [self.liveQuery(store.rows.one, { panel: thing }, { first: 1 })],
            ([{ rows }]) => !!rows.length,
          ),
        connect: async ({ key }, ctx) => {
          if (caller.kind !== "person") return "Connect from the panel";
          if (!(await available(workspace, ctx))) return "Exa disabled here";
          const old = await store.lookup({ panel: thing }, ctx);
          if (old.token && old.person !== caller.person)
            return "Only the connected person can change this key";
          if (key && !/^[-a-zA-Z0-9._:]{12,512}$/.test(key))
            return "Invalid API key format";
          let token = "";
          const value = new TextEncoder().encode(key);
          try {
            token = key ? await vault.put({ thing, value }, ctx) : "";
            value.fill(0);
            if (token) await stage(token);
            if (!(await available(workspace, ctx))) return "Exa disabled here";
            return await store.swap(
              {
                panel: thing,
                expected: old.token,
                token,
                person: caller.person,
                workspace,
              },
              ctx,
            );
          } catch {
            return "Vault unavailable";
          } finally {
            value.fill(0);
            writing.delete(token);
            await cleanup().catch(() => {});
          }
        },
        call: async (input, ctx) => {
          try {
            if (!(await available(workspace, ctx)))
              return { status: "Exa disabled here", json: "" };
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
            if (input.operation === "feed") await cleanup().catch(() => {});
            const scope = { panel: thing, token: link.token };
            const origin = addresses.value.find(
              (a) => a.kind === "host",
            )?.origin;
            const tg = notifier(link.workspace, link.person);
            if (input.operation === "feed" || input.operation === "alerts") {
              const { id = "", enabled } = JSON.parse(input.json || "{}");
              let alerts = "keep";
              if (input.operation === "alerts") {
                if (!input.confirm || !id || typeof enabled !== "boolean")
                  return {
                    status: "Confirm an alert change for one monitor",
                    json: "",
                  };
                if (enabled && !tg)
                  return { status: "Telegram is unavailable", json: "" };
                alerts = enabled ? tg!.target : "";
              }
              const data = JSON.parse(
                await store.feed({ ...scope, id, alerts }, ctx),
              );
              if (id && !data.monitors.length)
                return { status: "No local monitor", json: "" };
              if (caller.kind === "agent" && id)
                data.monitors[0].runs = data.monitors[0].runs.slice(0, 4);
              return {
                status: "ok",
                json: JSON.stringify({
                  ...data,
                  webhookReady: !!origin,
                  telegramReady: !!tg,
                }),
              };
            }
            if (input.operation === "subscribe") {
              if (!input.confirm)
                return { status: "Explicit confirmation required", json: "" };
              const spec = JSON.parse(input.json || "{}");
              if (spec.telegram === true && !tg)
                return { status: "Telegram is unavailable", json: "" };
              const target = spec.telegram === true ? tg!.target : "";
              delete spec.telegram;
              return await withSecret(
                vault,
                { thing, token: link.token },
                async (bytes) => {
                  if (!(await available(workspace, ctx)))
                    return { status: "Exa disabled here", json: "" };
                  return managed(
                    { ...input, json: JSON.stringify(spec) },
                    new TextDecoder().decode(bytes),
                    origin,
                    async (m, secret) => {
                      const value = new TextEncoder().encode(secret);
                      let handle: string;
                      try {
                        handle = await vault.put({ thing, value }, ctx);
                      } finally {
                        value.fill(0);
                      }
                      try {
                        await stage(handle);
                        const saved = await store.enroll(
                          {
                            ...scope,
                            id: m.id,
                            secret: handle,
                            data: JSON.stringify(initial(m, target)),
                          },
                          ctx,
                        );
                        if (saved !== "ok") throw Error();
                      } finally {
                        writing.delete(handle);
                        await cleanup().catch(() => {});
                      }
                    },
                    ctx.abortSignal,
                  );
                },
                ctx,
              );
            }
            const response = await withSecret(
              vault,
              { thing, token: link.token },
              async (bytes) => {
                if (!(await available(workspace, ctx)))
                  return { status: "Exa disabled here", json: "" };
                return run(
                  input,
                  new TextDecoder().decode(bytes),
                  caller.kind === "person",
                  fetch,
                  ctx.abortSignal,
                );
              },
              ctx,
            );
            const total =
              response.json && JSON.parse(response.json)?.costDollars?.total;
            if (
              typeof total === "number" &&
              Number.isFinite(total) &&
              total >= 0
            )
              await store
                .spend({ ...scope, amount: String(total) }, ctx)
                .catch(() => {});
            return response;
          } catch {
            return { status: "Connection unavailable", json: "" };
          }
        },
      };
    },
    deleted: async (thing, ctx) => {
      const store = await ctx.get(Store, {});
      await store.retire({ panel: thing }, ctx);
    },
  });
});
