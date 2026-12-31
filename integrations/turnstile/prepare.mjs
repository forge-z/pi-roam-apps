// Assemble the upstream provider from a reviewed Git object, not a working tree.
// This is not a Pi plugin and never installs, enables or configures one.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { isDeepStrictEqual } from "node:util";

const revision = "930834bce721ac713ee79bb7e05fb077142276cf";
const tree = "91e6e7e5cf06a403a00459c06b8a1fe8acfa85ce";
const [repo, out] = process.argv.slice(2);
if (!repo || !out || process.argv.length !== 4)
  throw Error(
    "Usage: node prepare.mjs <local upstream clone> <new folder outside Pi>",
  );
const git = (...args) =>
  execFileSync("git", ["--no-replace-objects", "-C", resolve(repo), ...args], {
    encoding: "utf8",
  });
if (git("rev-parse", revision + ":plugins/turnstile").trim() !== tree)
  throw Error("Unexpected provider tree");
const blob = (name) => git("cat-file", "blob", tree + ":" + name);
const manifest = JSON.parse(blob("plugin.json"));
const pkg = JSON.parse(blob("package.json"));
const lock = JSON.parse(
  readFileSync(new URL("./runtime-lock.json", import.meta.url), "utf8"),
);
if (
  manifest.name !== "rcarmo.turnstile" ||
  manifest.default !== "off" ||
  manifest.version !== "0.1.3" ||
  pkg.name !== lock.name ||
  pkg.version !== lock.version ||
  !isDeepStrictEqual(pkg.dependencies, lock.packages[""].dependencies)
)
  throw Error("Unexpected Turnstile metadata");
// No dev dependency on Playwright. Pi supplies the SDK. Keep the original identity and license.
delete pkg.devDependencies;
pkg.private = true;
const files = git("ls-tree", "-r", "--name-only", tree)
  .trim()
  .split("\n")
  .filter((name) =>
    /^(?:[a-z-]+\.(?:tsx?|module\.css|svg)|plugin\.json|LICENSE|(?:CHANGELOG|README|SECURITY)\.md|docs\/agent-guide\.md|test\/(?:service|signed-out|public-page)\.test\.ts)$/.test(
      name,
    ),
  );
const write = (name, contents) =>
  writeFileSync(join(out, name), contents, { flag: "wx", mode: 0o600 });
mkdirSync(out, { mode: 0o700 });
for (const dir of ["docs", "test"]) mkdirSync(join(out, dir), { mode: 0o700 });
for (const name of files) write(name, blob(name));
write("package.json", JSON.stringify(pkg, null, 2) + "\n");
write("package-lock.json", JSON.stringify(lock, null, 2) + "\n");
write(
  "tsconfig.json",
  JSON.stringify({
    extends: "@earendil-works/pi-roam/tsconfig.plugin.json",
    include: ["*.ts", "*.tsx"],
  }) + "\n",
);
console.log(
  "Prepared rcarmo.turnstile 0.1.3 (off). No installation or sign-in performed.",
);
