import { channel } from "node:diagnostics_channel";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  owner,
} from "@earendil-works/pi-roam/v1/testing";
import { Review } from "./contract.ts";

export async function native(t, plugin, count = 0) {
  const dir = fileURLToPath(new URL("./", import.meta.url));
  const server = await testServer({ plugins: [dir, plugin] }, ctx);
  const bots = [];
  t.after(async () => {
    try {
      for (const h of bots) await h.close(ctx);
    } finally {
      await server.close(ctx);
    }
  });
  for (let i = 0; i < count; i++) {
    const h = await testHarness(
      server,
      { plugins: [], settings: "agent thing" },
      ctx,
    );
    bots.push(h);
  }
  return {
    server,
    admin: await owner(server, ctx),
    sessions: bots.map((h) => h.session),
  };
}

export function review(client, session, input) {
  return client.root(
    async (root) => (await root.get(Review, { session })).change(input, root),
    ctx,
  );
}

export function setting(state, action, source, mode, index) {
  const { revision, settings } = state;
  const input = { action, source, mode, revision, expected: settings.version };
  if (index !== undefined) input.index = index;
  return input;
}

export function subscribe(t, name, offer) {
  const bus = channel(name);
  bus.subscribe(offer);
  const stop = () => bus.unsubscribe(offer);
  t.after(stop);
  return stop;
}
