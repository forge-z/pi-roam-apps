import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transport } from "./transport.ts";

export async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), "pi-telegram-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

export function privateMessage(date, text, fields = {}) {
  return {
    chat: { id: 42, type: "private" },
    from: { id: 42, is_bot: false },
    date,
    text,
    ...fields,
  };
}

// Real transport with synthetic JSON responses; no network fallback.
export function mockApi(cfg, respond) {
  return transport(cfg, new AbortController().signal, async (url, init) => {
    const result = await respond(url.split("/").at(-1), JSON.parse(init.body));
    return Response.json({ ok: true, result });
  });
}
