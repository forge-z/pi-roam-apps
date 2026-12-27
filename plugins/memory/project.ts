import {
  withTicks,
  type Context,
  Locate,
  NOT_ASKED,
} from "@earendil-works/pi-roam/v1";
import type { HeldThing } from "@earendil-works/pi-roam/v1/worker/harness";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { Book } from "./contract.ts";
import { parse, manualKey } from "./core.ts";
import { relevant, rank } from "./automatic.ts";
type Held = HeldThing<typeof Book>;
const setting = "memory.project";
const stamp = () => ({
  date: new Date().toISOString(),
  revision: crypto.randomUUID(),
});
// HeldThing.workspace is the viewing session even for inherited notebooks.
// Verify the book's actual home, not just depth: Global can also be one level up.
export async function projectHome(
  things: readonly Held[],
  local: Held,
  data: string,
  input: string,
  ctx: Context,
) {
  const command = /^pi memory: project ([a-z0-9-]{1,80})$/i.exec(input.trim());
  const id = command
    ? command[1]
    : parse(data).find((n) => n.key === setting)?.text;
  const candidate = id && things.find((t) => t.thing === id && t.depth === 1);
  if (!candidate || !withTicks(candidate.ref, "read")) return;
  try {
    return await chord(async (root) => {
      const result = (
        await root.get(Locate, {
          ...NOT_ASKED,
          workspace: local.workspace,
          thing: candidate.thing,
        })
      ).located.value;
      if (result.kind !== "ready" || result.placement !== "above") return;
      const { row, path } = result,
        parent = path.at(-2);
      if (
        path.at(-1)?.workspace === local.workspace &&
        parent?.kind === Project.name &&
        row.from === parent.workspace &&
        row.kind === Book.name &&
        row.thing === candidate.thing &&
        row.available &&
        !row.hidden &&
        row.letIn
      )
        return parent.workspace;
    }, ctx);
  } catch {
    return;
  }
}
export function projectContext(
  things: readonly Held[],
  local: Held,
  data: string,
  person: string,
  input: string,
  home: string | undefined,
) {
  const notes = parse(data),
    pin = notes.find((n) => n.key === setting);
  // Bind new consent to the verified project, not just to a movable book.
  const source = `project:${person}:${local.workspace}:${home}`;
  function find(id: string) {
    return things.find((t) => !!home && t.depth === 1 && t.thing === id);
  }
  const parent = pin?.source === source ? find(pin.text) : undefined;
  async function command(ctx: Context) {
    const match = /^pi memory: project (off|[a-z0-9-]{1,80})$/i.exec(
      input.trim(),
    );
    if (match) {
      const ref = withTicks(local.ref, "write");
      if (!ref || ref.data.value !== data) return true;
      const off = match[1].toLowerCase() === "off";
      if (!off && !withTicks(find(match[1])?.ref, "read")) return true;
      await ref.change(
        {
          key: setting,
          source,
          text: off ? "" : match[1],
          expected: pin?.revision ?? "",
          ...stamp(),
        },
        ctx,
      );
      return true;
    }
    const copy =
      /^pi memory: promote ([a-z0-9._-]+) ([a-z0-9-]+) ([a-z0-9-]+)$/i.exec(
        input.trim(),
      );
    if (!copy) return false;
    const note = notes.find((n) => n.key === copy[1] && n.revision === copy[2]);
    if (!parent || parent.thing !== copy[3] || !note || !manualKey(note.key))
      return true;
    const target = withTicks(parent.ref, "write");
    if (!target || withTicks(local.ref, "write")?.data.value !== data)
      return true;
    await target.change(
      {
        key: note.key,
        text: note.text,
        expected: "",
        source: "shared manually",
        ...stamp(),
      },
      ctx,
    );
    return true;
  }
  function hits() {
    const own = relevant(data, person, input).map((n) => ({
      ...n,
      scope: "session",
    }));
    if (!parent || own.length === 4) return own;
    const ref = withTicks(parent.ref, "read");
    if (!ref) return own;
    const keys = new Set(notes.map((n) => n.key));
    const shared = rank(
      parse(ref.data.value).filter((n) => manualKey(n.key) && !keys.has(n.key)),
      person,
      input,
    );
    return [...own, ...shared.map((n) => ({ ...n, scope: "project" }))].slice(
      0,
      4,
    );
  }
  return { command, hits };
}
