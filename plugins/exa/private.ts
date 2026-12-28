import {
  type SessionId,
  type Ctx,
  type FacetHost,
  type PiRoamPrincipal,
  NO_THING,
  ShareList,
  until,
  contribute,
  type IdOf,
  obj,
  opt,
} from "@earendil-works/pi-roam/v1";
import {
  Things,
  SessionAccess,
  callerKey,
  ConfigFiles,
  configFile,
  defineConfigFile,
} from "@earendil-works/pi-roam/v1/server";
import { exa, available } from "./plugin.ts";
import { Panel, panel } from "./contract.ts";
const reporter = exa.id("private-default");
const file = defineConfigFile({
  name: "forge.exa.json",
  format: "jsonc",
  schema: obj({ privatePanel: opt(panel) }),
  display: { "/privatePanel": "present" },
  reporters: [reporter],
});
type Selection = IdOf<typeof Panel> | null;
export const Selected = exa.registry<Selection, Selection>("selected", {
  version: 1,
});
export function serveSelection(host: FacetHost<PiRoamPrincipal>) {
  host.serve(Selected, { compose: (items) => items[0]?.value ?? null });
  contribute(host, exa.id("config-file"), (self) =>
    self.contribute(ConfigFiles, [file]),
  );
  contribute(host, reporter, (self) => {
    const selected = self.writable<Selection>(null);
    self.contribute(Selected, selected);
    const config = configFile(self, file);
    self.on(self.follow(config.attach), ({ value: state }) => {
      const { admin, pi } = state.layers;
      selected.set(
        admin.kind === "unreadable" || pi.kind === "unreadable"
          ? null
          : ((admin.kind === "read" ? admin.value.privatePanel : undefined) ??
              (pi.kind === "read" ? pi.value.privatePanel : undefined) ??
              null),
      );
      config.report({ generation: state.generation, reporter, entries: [] });
    });
  });
}

const defined = (value: unknown) => value !== undefined;

// Check actual session and agent shares, not just the worker's identity.
export async function privateOwner(
  ctx: Ctx<PiRoamPrincipal>,
  viewing?: SessionId,
) {
  const who = ctx.principal;
  if (who?.kind !== "worker" && who?.kind !== "person") return;
  const session = who.kind === "worker" ? who.session : viewing;
  if (!session) return;
  const owner = await (await ctx.get(Things, {})).owner({}, ctx);
  if (who.kind === "person" && who.person !== owner) return;
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKey(who),
  });
  const rights = await until(access.answer, defined, ctx);
  if (!rights?.ticks.includes("read")) return;
  const workspace = session;
  for (const thing of [NO_THING, rights.agentThing]) {
    const share = await ctx.get(ShareList, { workspace, thing });
    const current = await until(share.list, defined, ctx);
    let hasOwner = false;
    for (const { party, owner: isOwner } of current.rows) {
      if (party.kind === "agent" && party.session === session) continue;
      if (party.kind !== "person" || party.person !== owner) return;
      if (isOwner) hasOwner = true;
    }
    if (!hasOwner) return;
  }
  if (await available(session, ctx)) return owner;
}
