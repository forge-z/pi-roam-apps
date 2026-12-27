// Owner/share checks adapted from Roland Kákonyi's pi-roam-browser (MIT; LICENSE.roland).
import { Availability, available } from "./plugin.ts";
import {
  ThingsList,
  BACKGROUND_CONTEXT,
  withAbortSignal,
  type Ctx,
  forbidden,
  NO_THING,
  type PiRoamPrincipal,
  type SessionId,
  ShareList,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  callerKey,
  type ServerRuntime,
  SessionAccess,
  Things,
} from "@earendil-works/pi-roam/v1/server";

/** Private inheritance alone isn't enough: check direct grants on both objects as well. */
export async function requirePrivate(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  revoke?: () => void,
  cleanupOnly = false,
) {
  const denied = () => forbidden("Voice requires an owner-only session.");
  const principal = ctx.principal;
  if (
    !principal ||
    principal.kind === "server" ||
    (principal.kind === "worker" && principal.session !== session)
  )
    throw denied();
  const owner = await (await ctx.get(Things, {})).owner({}, ctx);
  if (principal.kind === "person" && principal.person !== owner) throw denied();
  if (!cleanupOnly) {
    const marker = await ctx.get(ThingsList, {
      workspace: session,
      kind: Availability.name,
      from: "",
    });
    const watch = await marker.list.watch(ctx);
    if (revoke) {
      watch.start(async (change) => {
        if (change.kind !== "value" || !change.value.rows.some(available))
          revoke();
      });
      void watch.closed.then(revoke);
    } else await watch.stop();
    if (!watch.value.rows.some(available)) throw denied();
  }
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKey(principal),
  });
  const answer = await until(
    access.answer,
    (value) => value !== undefined,
    ctx,
  );
  if (!answer?.ticks.includes("read")) throw denied();
  for (const thing of [NO_THING, answer.agentThing]) {
    const share = await ctx.get(ShareList, { workspace: session, thing });
    const current = await until(
      share.list,
      (value) => value !== undefined,
      ctx,
    );
    if (revoke) {
      const watch = await share.list.watch(ctx);
      if (JSON.stringify(current) !== JSON.stringify(watch.value))
        throw denied();
      watch.start(async () => revoke());
      void watch.closed.then(revoke);
    }
    const { rows } = current;
    if (
      !rows.some(
        (row) =>
          row.owner &&
          row.party.kind === "person" &&
          row.party.person === owner,
      )
    )
      throw denied();
    for (const { party } of rows) {
      if (party.kind === "person" && party.person === owner) continue;
      if (party.kind === "agent" && party.session === session) continue;
      throw denied();
    }
  }
  ctx.abortSignal?.throwIfAborted();
  return answer;
}

// Hold the owner's native references between calls. Even a brief loss of
// availability or privacy ends this approval. Aborting releases every watch.
export function guard(
  runtime: ServerRuntime,
  session: SessionId,
  principal: PiRoamPrincipal,
  signal: AbortSignal,
  revoke: () => void,
) {
  const ready = Promise.withResolvers<void>();
  const lost = () => {
    if (!signal.aborted) revoke();
  };
  void runtime.host
    .root(
      async (ctx) => {
        await requirePrivate(session, ctx, lost);
        signal.throwIfAborted();
        ready.resolve();
        await new Promise<void>((resolve) =>
          signal.addEventListener("abort", () => resolve(), { once: true }),
        );
      },
      withAbortSignal(signal, BACKGROUND_CONTEXT),
      { principal },
    )
    .catch((error) => {
      ready.reject(error);
      lost();
    });
  return ready.promise;
}
