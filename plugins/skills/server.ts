import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { mkdir, lstat } from "node:fs/promises";
import { join } from "node:path";
import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { ServerRuntime, admitOwner } from "@earendil-works/pi-roam/v1/server";
import { requirePrivate } from "./private.ts";
import { skills, prefSort, Availability } from "./plugin.ts";
import { Library } from "./contract.ts";
import { store } from "./store.ts";
export default defineFacet((host, facet) => {
  thingServer(host, Availability, { implement: () => ({}) });
  facet.contribute(Preferences, [prefSort]);
  let db: ReturnType<typeof store> | undefined;
  host.serve(
    Library,
    ({ session }) => ({
      change: async (input, ctx) => {
        const owner = await requirePrivate(session, ctx);
        if (!db) throw Error("Unavailable");
        return db.change(owner, input);
      },
    }),
    { admit: admitOwner, untraced: true },
  );
  contribute(host, skills.id("storage"), (self) => {
    const runtime = self.registry(ServerRuntime);
    self.open(
      async () => {
        const dir = join(runtime.value.dataDir, "server", "forge-skills");
        await mkdir(dir, { mode: 0o700, recursive: true });
        const info = await lstat(dir);
        if (
          !info.isDirectory() ||
          info.uid !== process.getuid?.() ||
          info.mode & 0o077
        )
          throw Error("Unsafe directory");
        const local = store(join(dir, "library.sqlite"));
        db = local;
        return () => {
          db = undefined;
          local.close();
        };
      },
      async (stop) => stop(),
    );
  });
});
