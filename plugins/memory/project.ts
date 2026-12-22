import { withTicks, type Context } from "@earendil-works/pi-roam/v1";
import type { HeldThing } from "@earendil-works/pi-roam/v1/worker/harness";
import type { Book } from "./contract.ts";
import { parse } from "./core.ts";
import { relevant, rank } from "./automatic.ts";
type Held = HeldThing<typeof Book>;
const setting = "memory.project";
const manual = (key: string) =>
  !/^(?:memory|auto|episode|procedure)\./.test(key);
const stamp = () => ({
  date: new Date().toISOString(),
  revision: crypto.randomUUID(),
});
export function projectContext(
  things: readonly Held[],
  local: Held,
  data: string,
  person: string,
  input: string,
) {
  const notes = parse(data),
    pin = notes.find((n) => n.key === setting);
  const source = `project:${person}:${local.workspace}`;
  function find(id: string) {
    return things.find(
      (t) => t.depth === 1 && t.thing === id && t.workspace !== local.workspace,
    );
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
    if (!parent || parent.thing !== copy[3] || !note || !manual(note.key))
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
      parse(ref.data.value).filter((n) => manual(n.key) && !keys.has(n.key)),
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
