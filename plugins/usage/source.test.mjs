import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  writeFile,
  readFile,
  mkdir,
  rm,
  chmod,
  utimes,
} from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { codex } from "./codex.ts";
import { source } from "./source.ts";
async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), "quota-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dir = join(home, ".pi-usage");
  await mkdir(dir, { mode: 0o700 });
  return { home, dir };
}
test("private config, opt in, coalesced Codex, Claude projection and stale cutoff", async (t) => {
  const { home, dir } = await fixture(t);
  let calls = 0;
  const load = source(home, async () => {
    calls++;
    return [{ label: "5h", used: 17 }];
  });
  assert.deepEqual(await load(), []);
  assert.equal(calls, 0);
  const input = {
    discard: "not-stored",
    rate_limits: {
      five_hour: {
        used_percentage: 20,
        resets_at: Math.floor(Date.now() / 1000) + 60,
        extra: "not-stored",
      },
    },
  };
  const job = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("claude-status.mjs", import.meta.url))],
    { env: { HOME: home }, input: JSON.stringify(input) },
  );
  assert.equal(job.status, 0);
  assert.equal(job.stdout.toString().trim(), "5h 20%");
  const snapshot = join(dir, "claude.json");
  assert.doesNotMatch(await readFile(snapshot, "utf8"), /not-stored/);
  const config = join(dir, "enabled.json");
  await writeFile(config, JSON.stringify({ codex: true, claude: true }), {
    mode: 0o600,
  });
  const [a, b] = await Promise.all([load(), load()]);
  assert.equal(calls, 1);
  assert.equal(a.length, 2);
  assert.equal(b[1].rows[0].used, 20);
  await utimes(snapshot, 1, 1);
  assert.equal((await load()).length, 1);
  await chmod(config, 0o644);
  assert.deepEqual(await load(), []);
});
test("stdio read only protocol, no requests for API key accounts, failed reads bounded", async (t) => {
  const { home, dir } = await fixture(t);
  const bin = join(dir, "fake");
  const { version } = JSON.parse(
    await readFile(new URL("./package.json", import.meta.url), "utf8"),
  );
  const script = (accountType) => `#!${process.execPath}
const expected = ['initialize', 'initialized', 'account/read', 'account/rateLimits/read'];
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const q = JSON.parse(line);
  if (q.method !== expected.shift()) process.exit(1);
  if (q.method === 'initialize' && q.params.clientInfo.version !== ${JSON.stringify(version)}) process.exit(1);
  if (!q.id) return;
  const result = q.id === 1 ? {} : q.id === 2
    ? { account: { type: ${JSON.stringify(accountType)} } }
    : { rateLimits: { primary: { windowDurationMins: 300, usedPercent: 5 } } };
  console.log(JSON.stringify({ id: q.id, result }));
});`;
  await writeFile(bin, script("chatgpt"), { mode: 0o700 });
  assert.deepEqual(await codex(bin, home), [{ label: "5h", used: 5 }]);
  await writeFile(bin, script("apiKey"));
  assert.deepEqual(await codex(bin, home), []);
  await writeFile(bin, `#!${process.execPath}\nsetTimeout(()=>{},5000)`);
  assert.deepEqual(await codex(bin, home, 80), []);
  assert.deepEqual(await codex(join(dir, "absent"), home), []);
});
test("removing consent during a pending read discards that result and cache", async (t) => {
  const { home, dir } = await fixture(t);
  const config = join(dir, "enabled.json");
  const enable = () =>
    writeFile(config, JSON.stringify({ codex: true }), { mode: 0o600 });
  await enable();
  const started = Promise.withResolvers(),
    released = Promise.withResolvers();
  let calls = 0;
  const load = source(home, async () => {
    calls++;
    started.resolve();
    await released.promise;
    return [{ label: "5h", used: calls }];
  });
  const pending = load();
  await started.promise;
  await rm(config);
  released.resolve();
  assert.deepEqual(await pending, []);
  await enable();
  assert.equal((await load())[0].rows[0].used, 2);
  await rm(config);
  assert.deepEqual(await load(), []);
  await enable();
  assert.equal((await load())[0].rows[0].used, 3);
});
