import { resolveBindings } from "./options.ts";
// Run as the Pi server account. Read a token from stdin, never from argv or git.
import { join } from "node:path";
import { mkdir, writeFile, rename, readFile } from "node:fs/promises";
import { validate } from "./service.ts";
import { transport } from "./transport.ts";
const [dataDir, session, person, user, topic] = process.argv.slice(2);
if (!dataDir || !dataDir.startsWith("/") || !user || process.stdin.isTTY)
  throw Error(
    "Use configure.sh with DATA_DIR SESSION_ID PERSON_ID TELEGRAM_USER_ID [TOPIC_ID]",
  );
let secret = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) secret += chunk;
const c = {
  session,
  person,
  user,
  token: secret.trim(),
  ...(topic === undefined ? {} : { topic: Number(topic) }),
};
validate([c]);
await transport(c, new AbortController().signal).verify();
const folder = join(dataDir, "server", "forge-telegram");
await mkdir(folder, { recursive: true, mode: 0o700 });
const file = join(folder, "bots.json");
let entries = [];
try {
  entries = JSON.parse(await readFile(file, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw Error("Cannot safely read existing bindings");
}
const next = [...entries, c];
validate(
  await resolveBindings(JSON.stringify(next), (name) =>
    readFile(join("/run/secrets", name), "utf8"),
  ),
);
const tmp = join(folder, crypto.randomUUID() + ".tmp");
await writeFile(tmp, JSON.stringify(next), {
  mode: 0o600,
  flag: "wx",
  flush: true,
});
await rename(tmp, file);
console.log(
  "Binding saved. Wait 10 seconds, then send /start in the private bot chat.",
);
