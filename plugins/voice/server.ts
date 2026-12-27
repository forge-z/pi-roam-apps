import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { LIVE, liveSession } from "./live.ts";
import { createHash, randomUUID } from "node:crypto";
import {
  defineFacet,
  BACKGROUND_CONTEXT as recovery,
  eq,
  query,
  until,
  contribute,
  type Ctx,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { AgentKind, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  admitOwner,
  OneThing,
  thingServer,
  ServerRuntime,
} from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { Availability, voice, prefMic } from "./plugin.ts";
import { Review, Cabinet, type State } from "./contract.ts";
import { requirePrivate, guard } from "./private.ts";
import { catalog, stream } from "./providers.ts";
import { str, obj, method, arr } from "@earendil-works/pi-roam/v1";
const scope = { person: str(), provider: str() },
  fields = { revision: str(), handle: str(), models: arr(str()) };
const Keys = voice.table("keys", {
  version: 1,
  columns: { ...scope, revision: str(), handle: str(), models: str() },
  key: ["person", "provider"],
});
const Staged = voice.table("staged", {
  version: 1,
  columns: { person: str(), handle: str() },
  key: ["person", "handle"],
});
const Pending = voice.table("cleanup", {
  version: 1,
  columns: { person: str(), handle: str() },
  key: ["person", "handle"],
});
export const Index = voice.local("index", {
  version: 2,
  params: {},
  members: {
    stage: method(obj({ person: str(), handle: str() }), str()),
    pending: method(obj({ person: str() }), arr(str())),
    forget: method(obj({ person: str(), handle: str() }), str()),
    read: method(obj(scope), obj(fields)),
    write: method(obj({ ...scope, ...fields, expected: str() }), str()),
  },
});
type Turn = {
  controller: AbortController;
  id: string;
  session: string;
  person: string;
  provider: string;
  revision: string;
  main: ConversationKey;
  live: boolean;
  reply?: string;
  renderer?: ReturnType<typeof liveSession>;
  link?: ReturnType<typeof stream>;
  phase:
    | "starting"
    | "listening"
    | "ending"
    | "draft"
    | "sending"
    | "waiting"
    | "review"
    | "rendering";
  timer?: ReturnType<typeof setTimeout>;
};
export default defineFacet((host, facet) => {
  thingServer(host, Availability, { implement: () => ({}) });
  facet.contribute(Preferences, [prefMic]);
  // A live writer pins its fresh, never-reused Secrets token. Correctness
  // doesn't depend on the pin: publishing must consume Staged atomically,
  // so a late commit cannot resurrect a token already claimed for removal.
  const writing = new Set<string>();
  host.serve(
    Index,
    (_, self) => {
      const table = self.table(Keys),
        staged = self.table(Staged),
        pending = self.table(Pending);
      return {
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
                    table,
                    query(Keys).where((r) => eq(r.handle, handle)),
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
        read: (scope, ctx) =>
          self.tx(async (tx) => {
            const row = await tx.get(table, scope);
            return {
              revision: row?.revision ?? "",
              handle: row?.handle ?? "",
              models: row ? (JSON.parse(row.models) as string[]) : [],
            };
          }, ctx),
        write: (
          { person, provider, revision, handle, models, expected },
          ctx,
        ) =>
          self.tx(async (tx) => {
            const key = { person, provider };
            const old = await tx.get(table, key);
            if ((old?.revision ?? "") !== expected) return "stale";
            if (handle && handle !== old?.handle) {
              if (!(await tx.get(staged, { person, handle }))) return "stale";
              tx.delete(staged, { person, handle });
            }
            if (old && old.handle !== handle)
              tx.put(pending, { person, handle: old.handle });
            if (handle)
              tx.put(table, {
                ...key,
                revision,
                handle,
                models: JSON.stringify(models),
              });
            else tx.delete(table, key);
            return "ok";
          }, ctx),
      };
    },
    { untraced: true },
  );
  thingServer(host, Cabinet, { implement: () => ({}) });
  // A single owner microphone, one bounded turn. No background listener or autonomous re-entry.
  let current: Turn | undefined;
  function stop(t = current) {
    if (!t) return;
    t.controller.abort();
    clearTimeout(t.timer);
    t.link?.close();
    t.renderer?.close();
    if (t === current) current = undefined;
  }
  function expire(t: Turn, seconds: number) {
    clearTimeout(t.timer);
    t.timer = setTimeout(() => stop(t), seconds * 1000);
  }
  contribute(host, voice.id("lifetime"), (self) => {
    self.open(
      async () => true,
      async () => stop(),
    );
  });
  host.serve(
    Review,
    ({ session }, principal, _, self) => {
      if (principal.kind !== "person") throw Error("Owner required");
      const person = principal.person,
        index = self.get(Index, {}),
        vault = self.get(Secrets, {}),
        seed = self.get(OneThing, { kind: Cabinet.name }).thing,
        runtime = self.registry(ServerRuntime);
      async function cleanup() {
        const thing = seed.value;
        if (!thing) return;
        for (const handle of await index.pending({ person }, recovery)) {
          try {
            await vault.remove({ thing, token: handle }, recovery);
            await index.forget({ person, handle }, recovery);
          } catch {
            /* Keep this row; other removals can still succeed. */
          }
        }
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
      async function main(ctx: Ctx<PiRoamPrincipal>, cleanupOnly = false) {
        const access = await requirePrivate(
          session,
          ctx,
          undefined,
          cleanupOnly,
        );
        if (!access.ticks.includes("send")) throw Error();
        const agent = await ctx.get(AgentKind.contract, {
          workspace: session,
          thing: access.agentThing,
        });
        const m = await until(agent.main, (v) => v !== undefined, ctx);
        if (!m) throw Error();
        return m;
      }
      return {
        change: async (input, ctx): Promise<State> => {
          const { provider, action } = input,
            scope = { person, provider };
          const conversation = await main(
            ctx,
            action === "remove" || action === "cancel",
          );
          const old = await index.read(scope, ctx);
          const state = {
            revision: old.revision,
            models: [...old.models],
            message: "",
          };
          const fail = (message: string) => ({ ...state, message });
          if (action === "get") {
            await cleanup().catch(() => {});
            return state;
          }
          if (input.revision !== old.revision)
            return fail("Connection changed. Refresh and try again.");
          const thing = seed.value;
          if (!thing) return fail("Vault not ready.");
          const use = <T>(fn: (key: string) => Promise<T>) =>
            withSecret(
              vault,
              { thing, token: old.handle },
              (bytes) => fn(new TextDecoder().decode(bytes)),
              ctx,
            );
          if (
            action === "connect" ||
            action === "refresh" ||
            action === "remove"
          ) {
            let fresh = "";
            try {
              const key = input.key?.trim() ?? "";
              const models =
                action === "remove"
                  ? []
                  : action === "refresh"
                    ? await use((k) => catalog(provider, k))
                    : await catalog(provider, key);
              if (action === "connect" && !models.length)
                return fail(
                  "No supported streaming models found. Key not saved.",
                );
              if ((await main(ctx, action === "remove")) !== conversation)
                throw Error();
              let handle = action === "refresh" ? old.handle : "";
              if (action === "connect") {
                const value = new TextEncoder().encode(key);
                try {
                  handle = await vault.put({ thing, value }, ctx);
                } finally {
                  value.fill(0);
                }
                fresh = handle;
                await stage(handle);
              }
              const revision = handle ? randomUUID() : "";
              if (
                (await index.write(
                  {
                    ...scope,
                    expected: old.revision,
                    revision,
                    handle,
                    models,
                  },
                  ctx,
                )) !== "ok"
              ) {
                throw Error();
              }
              if (
                current?.provider === provider &&
                current.revision === old.revision
              )
                stop();

              return {
                revision,
                models,
                message:
                  handle && !models.length ? "No compatible models." : "",
              };
            } catch {
              return fail(
                "Check key, model access or Vault. Reopen to verify the connection.",
              );
            } finally {
              writing.delete(fresh);
              await cleanup().catch(() => {});
            }
          }
          if (action === "start") {
            const binding = createHash("sha256")
              .update(JSON.stringify([session, conversation]))
              .digest("hex");
            if (input.binding !== undefined && input.binding !== binding)
              return fail("Main conversation changed. Start a new call.");
            if (current)
              return fail(
                "Another voice turn is open. Finish it or wait for expiry.",
              );
            const model = input.model;
            if (!model || !old.handle || !old.models.includes(model))
              return fail("Choose a listed model.");
            const t: Turn = {
              controller: new AbortController(),
              live: model === LIVE && provider === "OpenAI",
              id: randomUUID(),
              person,
              session,
              provider,
              revision: old.revision,
              main: conversation,
              phase: "starting",
            };
            current = t;
            expire(t, 15);
            try {
              await guard(
                runtime.value,
                session,
                principal,
                t.controller.signal,
                () => stop(t),
              );
              await use(async (key) => {
                if (current !== t) throw Error();
                t.link = stream(provider, model, key);
                if (!(await t.link.ready)) throw Error();
              });
              if (
                (await main(ctx)) !== conversation ||
                current !== t ||
                (await index.read(scope, ctx)).revision !== t.revision ||
                current !== t
              )
                throw Error();
              t.phase = "listening";
              expire(t, 75);
              return { ...state, phase: "listening", id: t.id, binding };
            } catch {
              stop(t);
              return fail(
                "Stream unavailable. Check model access and billing.",
              );
            }
          }
          const t = current;
          if (
            !t ||
            t.session !== session ||
            t.person !== person ||
            t.provider !== provider ||
            t.id !== input.id ||
            t.revision !== old.revision
          )
            return fail("Turn unavailable.");
          if (t.main !== conversation) {
            stop(t);
            return fail(
              "Main conversation changed. Check the original session.",
            );
          }
          try {
            if (action === "cancel") {
              stop(t);
              return state;
            }
            if (
              action === "render" &&
              t.phase === "review" &&
              t.live &&
              t.reply
            ) {
              t.phase = "rendering";
              expire(t, 50);
              try {
                const clip = await use(async (key) => {
                  if (
                    current !== t ||
                    (await main(ctx)) !== t.main ||
                    current !== t ||
                    !t.reply
                  )
                    throw Error();
                  t.renderer = liveSession(key, t.reply);
                  return t.renderer.result;
                });
                if (
                  current !== t ||
                  (await main(ctx)) !== t.main ||
                  current !== t ||
                  (await index.read(scope, ctx)).revision !== t.revision ||
                  current !== t
                )
                  throw Error();
                // Only a still-authorized, matching turn may offer local fallback.
                if (!clip) return { ...state, text: t.reply, phase: "reply" };
                return { ...state, clip, phase: "reply" };
              } catch {
                return fail("Live audio not confirmed. Use the text reply.");
              } finally {
                stop(t);
              }
            }
            if (action === "audio" && t.phase === "listening" && t.link)
              return {
                ...state,
                phase: "listening",
                id: t.id,
                text: t.link.append(input.data ?? ""),
              };
            if (action === "finish" && t.phase === "listening" && t.link) {
              t.phase = "ending";
              const text = await t.link.finish();
              if (!text || (await main(ctx)) !== t.main || current !== t)
                throw Error();
              t.link = undefined;
              t.phase = "draft";
              expire(t, 180);
              return { ...state, id: t.id, text, phase: "draft" };
            }
            const tag = "Pi Voice · " + t.id.slice(0, 8) + "-" + t.id.slice(-8);
            if (action === "send" && t.phase === "draft") {
              const text = input.data?.trim();
              if (!text || text.length > 4000) throw Error();
              t.phase = "sending";
              await runtime.value.host.root(async (root) => {
                const control = await root.get(SessionControl, { session });
                if (
                  (await control.answer({ conversation, entries: 1 }, root))
                    .state !== "idle" ||
                  (await main(ctx)) !== t.main ||
                  current !== t
                )
                  throw Error();
                await control.send(
                  {
                    conversation,
                    author: { kind: "plugin", plugin: voice.name, name: tag },
                    text,
                    requestId: t.id,
                  },
                  root,
                );
              }, ctx);
              if (current !== t) throw Error();
              t.phase = "waiting";
              expire(t, 240);
              return { ...state, id: t.id, phase: "waiting" };
            }
            if (action === "answer" && t.phase === "waiting") {
              const response = await runtime.value.host.root(
                async (root) =>
                  (await root.get(SessionControl, { session })).answer(
                    { conversation, entries: 100 },
                    root,
                  ),
                ctx,
              );
              if ((await main(ctx)) !== conversation || current !== t)
                throw Error();
              const last = response.answers.at(-1);
              if (
                response.state === "idle" &&
                last?.author?.kind === "plugin" &&
                last.author.plugin === voice.name &&
                last.author.name === tag
              ) {
                if (t.phase !== "waiting") return fail("Already answered.");
                if (t.live && last.text.trim() && last.text.length <= 240) {
                  t.phase = "review";
                  t.reply = last.text;
                  expire(t, 90);
                  return {
                    ...state,
                    id: t.id,
                    text: last.text,
                    phase: "reply",
                  };
                }
                stop(t);
                return { ...state, text: last.text, phase: "reply" };
              }
              return { ...state, id: t.id, phase: "waiting" };
            }
            return fail("Out of order.");
          } catch {
            stop(t);
            return fail(
              action === "send" || action === "answer"
                ? "Check the conversation before retrying."
                : "Voice turn stopped. No transcript sent.",
            );
          }
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
});
