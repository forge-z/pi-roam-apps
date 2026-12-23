// Operator-only, never imported by either facet.
import { join } from "node:path";
import { mkdir, mkdtemp, rm, writeFile, link, lstat } from "node:fs/promises";
import { cache, executable, version, check, isolated } from "./engine.ts";
if (
  process.argv[2] !== "--install" ||
  process.platform !== "linux" ||
  process.arch !== "x64"
)
  throw Error("Requires explicit --install on Linux x64");
await mkdir(cache, { recursive: true, mode: 0o700 });
const s = await lstat(cache);
if (!s.isDirectory() || s.uid !== process.getuid() || s.mode & 0o077)
  throw Error("Unsafe cache");
const dir = await mkdtemp(join(cache, "stage-"));
try {
  const url = `https://github.com/iOfficeAI/OfficeCLI/releases/download/v${version}/officecli-linux-x64`;
  const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (
    !res.ok ||
    new URL(res.url).protocol !== "https:" ||
    Number(res.headers.get("content-length")) !== 35572881
  )
    throw Error("Download failed");
  const bytes = Buffer.from(await res.arrayBuffer());
  check(bytes);
  const stage = join(dir, "officecli");
  await writeFile(stage, bytes, { flag: "wx", mode: 0o500 });
  if (
    (await isolated(stage, undefined, (_, run) => run("--version"))).trim() !==
    version
  )
    throw Error("Probe failed");
  await link(stage, executable);
  console.log("OfficeCLI " + version + " ready");
} finally {
  await rm(dir, { recursive: true, force: true });
}
