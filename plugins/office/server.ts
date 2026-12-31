import {
  defineFacet,
  allow,
  deny,
  constant,
  forbidden,
  type Ctx,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import {
  callerOfPrincipal,
  Things,
  OneThing,
} from "@earendil-works/pi-roam/v1/server";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
  machineAccess,
  machineAnswer,
  reachMachine,
  MachineConnections,
} from "@earendil-works/pi-roam/v1/server/environments";
import { office, Tools, names, Desk } from "./contract.ts";
import { requirePrivate } from "./private.ts";
import { DeskState, panel, operation } from "./desk.ts";
import { join } from "node:path";
const switches = office.thingValue(Tools, "switches", switchesValue(names));
export default defineFacet((host) => {
  serveToolSwitches(host, Tools, names, switches);
  const desks = new Map<string, DeskState>();
  host.serve(
    Desk,
    ({ session }, principal, _, self) => {
      const devices = self.registry(MachineConnections);
      async function access(ctx: Ctx<PiRoamPrincipal>) {
        await requirePrivate(session, ctx);
        const things = await ctx.get(Things, {}),
          device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing
            .value;
        if (!device || !ctx.principal || ctx.principal.kind === "server")
          throw forbidden("Not available");
        const caller = callerOfPrincipal(ctx.principal);
        if (
          machineAccess(
            caller,
            await machineAnswer(things, session, device, caller, ctx),
          ) !== "use"
        )
          throw forbidden("No machine access");
        const machine = await reachMachine(
          things,
          devices.value,
          session,
          device,
          ctx,
        );
        if (!machine) throw forbidden("Local machine required");
        const root = machine.uploads;
        const state = desks.get(session) ?? new DeskState();
        desks.set(session, state);
        return {
          root,
          state,
          dir: join(root, session),
          check: async () => {
            if ((await access(ctx)).root !== root)
              throw forbidden("Machine changed");
          },
        };
      }
      return {
        panel: async (p, ctx) => {
          if (principal.kind !== "person") throw forbidden("People only");
          const { state, dir, check } = await access(ctx);
          try {
            return await panel(state, dir, p, check, ctx.abortSignal);
          } catch {
            await check();
            return state.snapshot(
              "Could not complete. Refresh and check the document or field.",
            );
          }
        },
        document: async ({ request, root }, ctx) => {
          if (principal.kind !== "worker" || principal.session !== session)
            throw forbidden("Own session only");
          const { root: uploads, state, dir, check } = await access(ctx);
          if (root !== uploads) throw forbidden("This device only");
          if (request.action === "status") {
            const prefix = "OfficeCLI ready. ";
            if (state.taken) return { status: prefix + "Human control." };
            const active = state.active ? " Active: " + state.active : "";
            return { status: prefix + "Agent control." + active };
          }
          return operation(state, dir, request, false, check, ctx.abortSignal);
        },
      };
    },
    {
      admit: ({ session }, p) =>
        constant(
          p.kind === "person" || (p.kind === "worker" && p.session === session)
            ? allow({})
            : deny("No access"),
        ),
      untraced: true,
    },
  );
});
