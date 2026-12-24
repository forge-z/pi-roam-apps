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
    return {
      status,
      revision: this.revision,
      taken: this.taken,
      active: this.active,
    };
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
    if (state.revision !== revision) {
      await unlink(path);
      throw Error("Cancelled");
    }
    state.select(file, output);
  } finally {
    await unlink(stage);
  }
  return path;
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
    state.active &&
    state.active !== req.file
  )
    return {
      status:
        "Another file is active. Check status and inspect the intended file first.",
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
      if (report.image && req.file && input) {
        if (!input.equals(await load(dir, req.file))) throw Error("Changed");
        state.check(revision);
      }
      if (req.file && input && req.action === "inspect")
        state.select(req.file, input);
      return report;
    }
    await folder(dir);
    if (req.file && input && !input.equals(await load(dir, req.file)))
      throw Error("Source changed");
    const path = await publish(
      dir,
      req.format,
      output,
      state,
      revision,
      check,
      signal,
    );
    return { ...report, path };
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
    return {
      ...state.snapshot(result.status),
      ...(result.warning ? { warning: result.warning } : {}),
    };
  }
  const file = p.file ?? state.active,
    format = fileFormat(file);
  if (!format || (!state.taken && state.active !== file))
    throw Error("Take control");
  await folder(dir);
  const input = await load(dir, file);
  if (
    p.action !== "open" &&
    (state.active !== file || state.fingerprint !== hash(input))
  )
    throw Error("Changed");
  if (p.action === "download") {
    await check();
    state.check(p.revision);
    return { ...state.snapshot(), download: input };
  }
  if (state.busy) return state.snapshot("Office busy");
  state.busy = true;
  try {
    if (p.action === "field" && p.target && state.taken) {
      const field = await fieldText(format, file, input, p.target, signal);
      await check();
      state.check(p.revision);
      return { ...state.snapshot(), field };
    }
    if (p.action === "visual") {
      const report = await processDocument(
        { action: "inspect", file, format, view: "visual", page: p.page ?? 1 },
        input,
        signal,
      );
      await check();
      state.check(p.revision);
      if (!input.equals(await load(dir, file))) throw Error("Changed");
      state.check(p.revision);
      return {
        ...state.snapshot(report.status),
        image: report.image!,
        pages: report.pages!,
        warning: report.warning!,
      };
    }
    if (p.action !== "open") throw Error("Not available");
    const report = await processDocument(
      { action: "inspect", file, format, view: "text" },
      input,
      signal,
    );
    await check();
    state.check(p.revision);
    if (file !== state.active || hash(input) !== state.fingerprint)
      state.select(file, input);
    return {
      ...state.snapshot(report.status),
      content: report.content ?? "",
      warning: report.warning ?? "",
    };
  } finally {
    state.busy = false;
  }
}
