// Optional Claude Code statusLine command. Never persist the full input.
import { homedir } from "node:os";
import { mkdir, lstat, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
try {
  let raw = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > 262144) throw Error();
  }
  const data = JSON.parse(raw).rate_limits,
    rate_limits = {};
  for (const key of ["five_hour", "seven_day"]) {
    const w = data?.[key];
    if (
      !w ||
      typeof w.used_percentage !== "number" ||
      !Number.isFinite(w.used_percentage) ||
      w.used_percentage < 0 ||
      w.used_percentage > 100 ||
      !Number.isSafeInteger(w.resets_at) ||
      w.resets_at <= Date.now() / 1000
    )
      continue;
    rate_limits[key] = {
      used_percentage: w.used_percentage,
      resets_at: w.resets_at,
    };
  }
  const dir = join(homedir(), ".pi-usage");
  await mkdir(dir, { mode: 0o700, recursive: true });
  const stat = await lstat(dir);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || stat.mode & 0o077)
    throw Error();
  const tmp = join(dir, randomUUID());
  await writeFile(tmp, JSON.stringify({ rate_limits }), {
    mode: 0o600,
    flag: "wx",
  });
  await rename(tmp, join(dir, "claude.json"));
  console.log(
    Object.entries(rate_limits)
      .map(
        ([k, w]) =>
          `${k === "five_hour" ? "5h" : "Week"} ${w.used_percentage}%`,
      )
      .join(" · "),
  );
} catch {
  process.exitCode = 1;
}
