import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Availability as BridgeAccess } from "./plugin.ts";
import {
  ThingsList,
  BACKGROUND_CONTEXT as ctx,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  within,
  testServer,
  testModelProvider,
  ids,
  TEST_MODEL_PROVIDER,
  owner,
} from "@earendil-works/pi-roam/v1/testing";
import { Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { adapter } from "./pi.ts";
const ROOT = fileURLToPath(new URL("./", import.meta.url));

// Scripted providers only. The tests call the adapter directly rather
// than retrying like the live listener, so wait for Telegram to seed.
export async function session(
  t,
  name,
  script,
  { extraPlugins = [], ...options } = {},
) {
  const server = await testServer(
    { plugins: [ROOT, ...extraPlugins, TEST_MODEL_PROVIDER] },
    ctx,
  );
  t.after(() => server.close(ctx));
  const principal = await owner(server, ctx);
  const workspace = await server.host.root(
    async (root) => (await root.get(Things, {})).pi({}, root),
    ctx,
  );

  const model = (provider) => ({
    provider,
    model: ids.model("faux-1"),
    thinking: "off",
  });
  const provider = await testModelProvider(
    server,
    {
      workspace,
      by: principal,
      script: await script({ server, workspace, by: principal, model }),
    },
    ctx,
  );
  const h = await server.host.root(
    async (root) =>
      makeWorkspace(
        await root.get(Things, {}),
        SessionWorkspace,
        {
          workspace,
          name,
          input: {
            model: model(provider),
          },
          by: { kind: "person", person: principal.person },
        },
        root,
      ),
    ctx,
  );
  const c = {
    session: h.workspace,
    person: principal.person,
    user: "42",
    token: "123456:synthetic",
    ...options,
  };
  await server.host.root(async (root) => {
    const list = await root.get(ThingsList, {
      workspace: c.session,
      kind: BridgeAccess.name,
      from: "",
    });
    await until(
      list.list,
      (v) => v.rows.some((r) => r.available && r.letIn),
      within("Telegram seed", root),
    );
  }, ctx);
  const pi = adapter(server.host, c, ctx);

  return { server, principal, provider, cfg: c, pi };
}

export async function pollUntilDone(pending, attempts, interval) {
  for (let i = 0; i < attempts; i++) {
    if (await pending.poll()) break;
    await delay(interval);
  }
}
