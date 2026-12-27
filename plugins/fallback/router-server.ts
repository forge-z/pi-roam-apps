import { randomUUID, createHash } from "node:crypto";
import {
  allow,
  constant,
  defineFacet,
  deny,
  method,
  obj,
  SessionId,
  until,
  json,
  opt,
  str,
  type Static,
} from "@earendil-works/pi-roam/v1";
import {
  thingServer,
  ServerRuntime,
  admitOwner,
  Things,
  makeThing,
} from "@earendil-works/pi-roam/v1/server";
import {
  ModelRows,
  modelRows,
  ModelDefinitions,
} from "@earendil-works/pi-roam/v1/server/providers";
import {
  SessionModels,
  ProviderId,
  type ModelId,
  type ProviderTypeId,
} from "@earendil-works/pi-roam/v1/providers";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  Router,
  Access,
  Setup,
  auto,
  Pins,
  plan,
  type Status,
  type Ref,
} from "./route.ts";
import { fallback, available } from "./plugin.ts";
import { requirePrivate } from "./private.ts";
const rows = fallback.local("rows", {
  version: 1,
  params: {},
  members: { rows: ModelRows },
});
const model = {
  id: auto as ModelId,
  api: auto,
  provider: auto as ProviderTypeId,
  name: "Pi Fallback • Auto",
  baseUrl: "",
  reasoning: false,
  contextWindow: 128000,
  maxTokens: 8192,
  input: ["text"],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
};
const config = obj({
  plan,
  provider: ProviderId,
  a: ConversationKey,
  b: ConversationKey,
});
type Config = Static<typeof config>;
const routes = fallback.table("routes", {
  version: 1,
  columns: { session: SessionId, data: json(config, { version: 1 }) },
  key: ["session"],
});
const store = fallback.local("store", {
  version: 1,
  params: {},
  members: {
    read: method(obj({ session: SessionId }), obj({ value: opt(config) })),
    write: method(obj({ session: SessionId, data: config, expected: str() })),
  },
});
const same = (a: Ref, b: Ref) =>
  a.provider === b.provider && a.model === b.model;
const refused = async () => {
  throw Error("Configure in Fallback");
};
export const routerServer: Parameters<typeof defineFacet>[0] = (host, part) => {
  const busy = new Set<string>();
  host.serve(store, (_, self) => {
    const table = self.table(routes);
    return {
      read: ({ session }, ctx) =>
        self.tx(
          async (tx) => ({ value: (await tx.get(table, { session }))?.data }),
          ctx,
        ),
      write: ({ session, data, expected }, ctx) =>
        self.tx(async (tx) => {
          if (
            ((await tx.get(table, { session }))?.data.plan.revision ?? "") !==
            expected
          )
            throw Error("Changed");
          tx.put(table, { session, data });
          return null;
        }, ctx),
    };
  });
  host.serve(rows, (_, self) => ({
    rows: modelRows(
      self,
      constant([
        {
          model: model.id,
          name: model.name,
          reasoning: model.reasoning,
          thinkingLevels: Array.of<"off">("off"),
          contextWindow: model.contextWindow,
          cost: model.cost,
        },
      ]),
    ),
  }));
  thingServer(host, Router, {
    implement: ({ self, workspace }) => ({
      info: constant({
        providerType: model.provider,
        providerName: "Pi Fallback",
        method: "api_key" as const,
        status: "signedIn" as const,
        catalog: { kind: "listed" as const },
      }),
      models: self.list("models", self.get(rows, {}).rows).value,
      authorize: async (_, ctx) => {
        if (!(await available(workspace, ctx)))
          throw Error("Fallback disabled here");
        return { auth: {} };
      },
      signInAgain: refused,
      refreshModels: refused,
      modelsRefreshedAt: constant({ kind: "none" as const }),
      promptCache: constant({ retention: "short" as const, warm: false }),
      setPromptCache: refused,
    }),
  });
  part.contribute(ModelDefinitions, [
    {
      kind: Router.name,
      definition: async (_, id) => (id === model.id ? model : undefined),
    },
  ]);
  host.serve(
    Access,
    (_, __, { session }, self) => {
      const db = self.get(store, {});
      return {
        resolve: async ({ provider }, ctx) => {
          const cfg = (await db.read({ session }, ctx)).value;
          if (!cfg || cfg.provider !== provider) throw Error("No route");
          const access = await requirePrivate(session, ctx);
          const owner = await (await ctx.get(Things, {})).owner({}, ctx);
          if (owner !== cfg.plan.owner) throw Error();
          const agent = await ctx.get(AgentKind.contract, {
            workspace: session,
            thing: access.agentThing,
          });
          const main = await until(agent.main, (v) => v !== undefined, ctx);
          if (main !== cfg.plan.main) throw Error();
          const selected = await until(
            agent.model,
            (v) => v !== undefined,
            ctx,
          );
          if (!(await available(session, ctx)))
            throw Error("Fallback disabled here");
          if (selected?.provider !== provider || selected.model !== auto)
            return { ...cfg.plan, enabled: false };
          return cfg.plan;
        },
      };
    },
    {
      admit: (_, p) =>
        constant(
          p.kind === "worker"
            ? allow({ session: p.session })
            : deny("Worker only"),
        ),
      untraced: true,
    },
  );
  host.serve(
    Setup,
    ({ session }, principal, _, self) => {
      if (principal.kind !== "person") throw Error();
      const db = self.get(store, {}),
        runtime = self.registry(ServerRuntime);
      return {
        change: async (input, ctx): Promise<Status> => {
          const access = await requirePrivate(session, ctx, input.op);
          if (
            !access.ticks.includes("configure") ||
            !access.ticks.includes("send")
          )
            throw Error();
          const agent = await ctx.get(AgentKind.contract, {
            workspace: session,
            thing: access.agentThing,
          });
          const main = await until(agent.main, (x) => x !== undefined, ctx),
            current = await until(agent.model, (x) => x !== undefined, ctx);
          if (!main || !current) throw Error();
          const cfg = (await db.read({ session }, ctx)).value;
          return runtime.value.host.root(async (root) => {
            const catalog = await root.get(SessionModels, {
              workspace: session,
              agents: "own",
            });
            await until(catalog.complete, (v) => v === true, root);
            const entries = (await catalog.list!({}, root)).flatMap((g) =>
              g.models
                .filter(
                  (m) =>
                    m.model !== auto && m.contextWindow >= model.contextWindow,
                )
                .map((m) => ({
                  label: `${g.name || g.providerName} · ${m.model}`,
                  ref: { provider: g.provider, model: m.model },
                })),
            );
            const primary = cfg?.plan.primary ?? {
              provider: current.provider,
              model: current.model,
            };
            const choices = entries.filter((e) => !same(primary, e.ref));
            const name = (r: Ref) =>
              entries.find((e) => same(r, e.ref))?.label ?? "";
            const view = (c?: Config): Status => ({
              configured: !!c,
              primary: name(primary)
                ? name(primary) + " · " + (c?.plan.thinking ?? current.thinking)
                : "",
              choices,
              reserve: c ? name(c.plan.reserve) : "",
              enabled: !!c?.plan.enabled,
              selected:
                !!c &&
                current.provider === c.provider &&
                current.model === auto,
              revision: createHash("sha256")
                .update(JSON.stringify([main, current, entries, c]))
                .digest("hex"),
            });
            if (input.op === "get") return view(cfg);
            if (busy.has(session) || input.expected !== view(cfg).revision)
              throw Error("Changed");
            busy.add(session);
            try {
              let next: Config;
              if (input.op === "prepare") {
                const reserve = input.reserve;
                if (
                  cfg ||
                  !reserve ||
                  same(primary, reserve) ||
                  !name(primary) ||
                  !name(reserve)
                )
                  throw Error("Unavailable");
                const { a, b } = await (
                  await root.get(Pins, { session })
                ).prepare({ main, primary, reserve }, root);
                if (!(await available(session, ctx)))
                  throw Error("Fallback disabled here");
                const { thing } = await makeThing(
                  await root.get(Things, {}),
                  Router,
                  {
                    workspace: session,
                    name: "Pi Fallback",
                    input: {},
                    by: { kind: "person", person: principal.person },
                  },
                  root,
                );
                next = {
                  provider: thing,
                  a,
                  b,
                  plan: {
                    main,
                    owner: principal.person,
                    thinking: current.thinking,
                    since: 0,
                    primary,
                    reserve,
                    revision: randomUUID(),
                    enabled: false,
                  },
                };
              } else {
                if (
                  !cfg ||
                  cfg.plan.owner !== principal.person ||
                  (input.op === "enable" &&
                    (cfg.plan.main !== main ||
                      !view(cfg).selected ||
                      !name(primary) ||
                      !name(cfg.plan.reserve)))
                )
                  throw Error("Unavailable");
                next = {
                  ...cfg,
                  plan: {
                    ...cfg.plan,
                    enabled: input.op === "enable",
                    since: Date.now(),
                    revision: randomUUID(),
                  },
                };
              }
              const fresh = await requirePrivate(session, ctx, input.op);
              if (
                fresh.agentThing !== access.agentThing ||
                !fresh.ticks.includes("configure") ||
                !fresh.ticks.includes("send")
              )
                throw Error("Access changed");
              await db.write(
                { session, data: next, expected: cfg?.plan.revision ?? "" },
                ctx,
              );
              return view(next);
            } finally {
              busy.delete(session);
            }
          }, ctx);
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
};
