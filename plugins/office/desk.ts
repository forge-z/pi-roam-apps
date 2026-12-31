import { randomUUID, createHash } from "node:crypto";
import {
  mkdir,
  readdir,
  realpath,
  open,
  link,
  unlink,
  lstat,
} from "node:fs/promises";
import { join } from "node:path";
import type { PanelState, PanelInput, Request } from "./contract.ts";
import { readRegular } from "./engine.ts";
import { cap } from "./archive.ts";
import { spreadsheet } from "./spreadsheet.ts";
import { plan, processDocument, fieldText } from "./document.ts";
import { fileFormat } from "./format.ts";
const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");
export class DeskState {
  revision: string = randomUUID();
  taken = false;
  active = "";
  fingerprint = "";
  busy = false;
  snapshot(status = "Ready"): PanelState {
    const { revision, taken, active } = this;
    return { status, revision, taken, active };
  }
  check(revision?: string) {
    if (revision !== this.revision) throw Error("Stale");
  }
  control(take: boolean, revision?: string) {
    this.check(revision);
    this.taken = take;
    this.revision = randomUUID();
    return this.snapshot();
  }
  select(file: string, data: Buffer) {
    this.revision = randomUUID();
    this.active = file;
    this.fingerprint = hash(data);
  }
}
async function folder(dir: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if ((await realpath(dir)) !== dir) throw Error("Location");
}
async function load(dir: string, name: string) {
  if (!fileFormat(name)) throw Error("Name");
  const path = join(dir, name);
  if ((await lstat(path)).nlink !== 1) throw Error("Link");
  return readRegular(path, cap);
}
// Recheck the exact bytes used by the engine, after the last access check.
async function unchanged(dir: string, file: string, input: Buffer) {
  await folder(dir);
  if (!input.equals(await load(dir, file))) throw Error("Source changed");
}
export async function publish(
  dir: string,
  format: Request["format"],
  output: Buffer,
  state: DeskState,
  revision: string,
  check: () => Promise<void>,
  signal?: AbortSignal,
) {
  const file = randomUUID() + "-office." + format,
    path = join(dir, file),
    stage = join(dir, "." + randomUUID());
  const handle = await open(stage, "wx", 0o600);
  let linked = false;
  try {
    try {
      try {
        await handle.writeFile(output);
      } finally {
        await handle.close();
      }
      await check();
      signal?.throwIfAborted();
      state.check(revision);
      await link(stage, path);
      linked = true;
    } finally {
      await unlink(stage);
    }
    signal?.throwIfAborted();
    state.check(revision);
    state.select(file, output);
    return path;
  } catch (error) {
    if (linked) await unlink(path);
    throw error;
  }
}
export async function operation(
  state: DeskState,
  dir: string,
  req: Request,
  person: boolean,
  check: () => Promise<void>,
  signal?: AbortSignal,
) {
  if (!person && state.taken)
    return { status: "Human control. Wait for handback." };
  if (
    !person &&
    req.action === "edit" &&
    (!state.active ||
      state.active !== req.file ||
      req.revision !== state.revision)
  )
    return {
      status: "Inspect the intended file first and pass its current revision.",
    };
  if (state.busy) return { status: "Office busy" };
  state.busy = true;
  const revision = state.revision;
  try {
    plan(req);
    await folder(dir);
    const input = req.file ? await load(dir, req.file) : undefined;
    if (
      req.action === "edit" &&
      req.file === state.active &&
      input &&
      hash(input) !== state.fingerprint
    )
      throw Error("Source changed");
    const { output, ...report } = await processDocument(req, input, signal);
    await check();
    state.check(revision);
    if (!output) {
      if (req.file && input) {
        await unchanged(dir, req.file, input);
        signal?.throwIfAborted();
        state.check(revision);
      }
      if (req.file && input && req.action === "inspect")
        state.select(req.file, input);
      return { ...report, revision: state.revision };
    }
    await folder(dir);
    const path = await publish(
      dir,
      req.format,
      output,
      state,
      revision,
      async () => {
        await check();
        if (req.file && input) await unchanged(dir, req.file, input);
      },
      signal,
    );
    return { ...report, path, revision: state.revision };
  } finally {
    state.busy = false;
  }
}
export async function panel(
  state: DeskState,
  dir: string,
  p: PanelInput,
  check: () => Promise<void>,
  signal?: AbortSignal,
): Promise<PanelState> {
  if (p.action === "list") {
    await folder(dir);
    const files = (await readdir(dir, { withFileTypes: true }))
      .filter((f) => f.isFile() && fileFormat(f.name))
      .map((f) => f.name)
      .sort()
      .slice(0, 200);
    await check();
    return { ...state.snapshot(), files };
  }
  state.check(p.revision);
  if (p.action === "take" || p.action === "release")
    return state.control(p.action === "take", p.revision);
  if (p.action === "upload") {
    const format = fileFormat(p.file ?? "");
    if (!state.taken || !format || !p.upload || state.busy)
      throw Error("Upload unavailable");
    state.busy = true;
    const revision = state.revision;
    try {
      const data = Buffer.from(p.upload);
      const report = await processDocument(
        { action: "inspect", file: p.file!, format, view: "text" },
        data,
        signal,
      );
      await folder(dir);
      await publish(dir, format, data, state, revision, check, signal);
      return {
        ...state.snapshot("Added to session"),
        content: report.content ?? "",
        warning: report.warning ?? "",
      };
    } finally {
      state.busy = false;
    }
  }
  if (p.action === "save") {
    const req = p.request;
    if (
      !state.taken ||
      !req ||
      !(
        req.action === "create" ||
        (req.action === "edit" && req.file === state.active)
      )
    )
      throw Error("Control required");
    const result = await operation(state, dir, req, true, check, signal);
    if (!("revision" in result)) return state.snapshot(result.status);
    state.check(result.revision);
    return {
      ...state.snapshot(result.status),
      ...(result.warning ? { warning: result.warning } : {}),
    };
  }
  const file = p.file ?? state.active,
    format = fileFormat(file);
  if (!format || (!state.taken && state.active !== file))
    throw Error("Take control");
  if (state.busy) return state.snapshot("Office busy");
  state.busy = true;
  try {
    await folder(dir);
    const input = await load(dir, file);
    state.check(p.revision);
    async function verify() {
      await check();
      await unchanged(dir, file, input);
      signal?.throwIfAborted();
      state.check(p.revision);
    }
    if (
      p.action !== "open" &&
      (state.active !== file || state.fingerprint !== hash(input))
    )
      throw Error("Changed");
    if (p.action === "grid" && format === "xlsx") {
      // Exactly the selected, validated bytes, as for downloads. No CLI rendering.
      const grid = spreadsheet(input, p.sheet ?? 1);
      await verify();
      return { ...state.snapshot(), grid };
    }
    if (p.action === "download") {
      await verify();
      return { ...state.snapshot(), download: input };
    }
    if (p.action === "field" && p.target && state.taken) {
      const field = await fieldText(format, file, input, p.target, signal);
      await verify();
      return { ...state.snapshot(), field };
    }
    const visual = p.action === "visual";
    if (!visual && p.action !== "open") throw Error("Not available");
    const report = await processDocument(
      {
        action: "inspect",
        file,
        format,
        ...(visual ? { view: "visual", page: p.page ?? 1 } : { view: "text" }),
      },
      input,
      signal,
    );
    await verify();
    const { status, content, image, pages, warning } = report;
    if (visual) return { ...state.snapshot(status), image, pages, warning };
    if (file !== state.active || hash(input) !== state.fingerprint)
      state.select(file, input);
    return {
      ...state.snapshot(status),
      content: content ?? "",
      warning: warning ?? "",
    };
  } finally {
    state.busy = false;
  }
}
