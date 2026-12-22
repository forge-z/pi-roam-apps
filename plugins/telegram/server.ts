import {
  contribute,
  defineFacet,
  withAbortSignal,
  BACKGROUND_CONTEXT,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { join } from "node:path";
import { telegram } from "./plugin.ts";
import { adapter } from "./pi.ts";
import { run } from "./service.ts";

export default defineFacet((host) => {
  contribute(host, telegram.id("bridge"), (self) => {
    const runtime = self.registry(ServerRuntime);
    self.open(
      async (ctx) => {
        const controller = new AbortController();
        const signal = AbortSignal.any([controller.signal, ctx.abortSignal!]);
        const dir = join(runtime.value.dataDir, "server", "forge-telegram");
        const task = run(dir, signal, (cfg, stop) =>
          adapter(
            runtime.value.host,
            cfg,
            withAbortSignal(stop, BACKGROUND_CONTEXT),
          ),
        );
        return { controller, task };
      },
      async (handle) => {
        handle.controller.abort();
        await handle.task;
      },
    );
  });
});
