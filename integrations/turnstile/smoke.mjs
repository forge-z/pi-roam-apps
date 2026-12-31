// Only run against a reviewed staging folder, never a live installation.
import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { get } from "node:http";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
const source = resolve(process.argv[2]);
const root = mkdtempSync(join(tmpdir(), "turnstile-smoke-"));
try {
  const shared = join(root, "shared"),
    copy = join(shared, "turnstile"),
    fixture = join(root, "address");
  mkdirSync(shared);
  cpSync(source, copy, { recursive: true });
  const path = join(copy, "plugin.json");
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  assert.equal(manifest.name, "rcarmo.turnstile");
  assert.equal(manifest.default, "off");
  mkdirSync(fixture);
  writeFileSync(
    join(fixture, "plugin.json"),
    JSON.stringify({
      name: "test.address",
      title: "Test address",
      description: "Synthetic Pi host for a disposable test.",
      version: "0.1.0",
    }),
  );
  writeFileSync(
    join(fixture, "server.ts"),
    `import {defineFacet} from '@earendil-works/pi-roam/v1';
 import {Http} from '@earendil-works/pi-roam/v1/server';
 export default defineFacet((_,self)=>{self.contribute(Http,{hosts:['mobile.example.test'],routes:{}})});`,
  );
  for (const on of [false, true]) {
    // The test host explicitly loads plugins under test, even if disabled by default.
    const s = await testServer(
      on
        ? { plugins: [copy, fixture] }
        : { plugins: [fixture], sharedRoot: shared },
      ctx,
    );
    try {
      const request = (host, url) =>
        new Promise((ok, fail) =>
          get(
            {
              hostname: "127.0.0.1",
              port: s.port,
              headers: { host },
              path: url,
            },
            (res) => {
              let html = "";
              res.setEncoding("utf8");
              res.on("data", (s) => (html += s));
              res.on("end", () => ok({ status: res.statusCode, html }));
              res.on("error", fail);
            },
          ).on("error", fail),
        );
      const prefix = "/_pi-roam/sign-in/turnstile/";
      assert.equal(
        (await request("mobile.example.test", prefix + "available")).status,
        on ? 204 : 404,
      );
      const page = await request("mobile.example.test", prefix);
      assert.equal(page.status, on ? 200 : 404);
      if (on) {
        assert.match(page.html, /Use a passkey/);
        assert.match(page.html, /Use a code instead/);
      }
      assert.equal((await request("localhost:" + s.port, prefix)).status, 404);
      assert.equal(s.errors.length, 0);
    } finally {
      await s.close(ctx);
    }
  }
  console.log(
    "Disposable host: off by default; registered address only; passkey and code choices present. No authentication performed.",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
