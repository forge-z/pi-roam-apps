import { exa } from "./plugin.ts";
import { createHmac, timingSafeEqual } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import type {
  HttpRequest,
  HttpResponse,
} from "@earendil-works/pi-roam/v1/server";
import { run, type Request } from "./core.ts";
const format = "monitor-event.v1";
export const hookPath = exa.route("webhook");
const short = (s: unknown, size = 160) =>
  typeof s === "string" ? s.slice(0, size) : "";
export const validId = (s: unknown): s is string =>
  typeof s === "string" && /^[a-zA-Z0-9_-][\w.:-]{0,199}$/.test(s);
export type Entry = {
  id: string;
  at: string;
  status: string;
  count: number;
  summary: string;
  items: { title: string; url: string; excerpt: string }[];
};
export type Feed = {
  id: string;
  name: string;
  status: string;
  period: string;
  next: string;
  updated: number;
  seen: string[];
  runs: Entry[];
  target: string;
};
export function initial(m: any, target: string): Feed {
  return {
    id: m.id,
    name: short(m.name || m.search?.query || m.url || m.id),
    period: short(m.trigger?.period),
    status: short(m.status),
    next: short(m.nextRunAt),
    updated: Date.parse(m.updatedAt) || 0,
    seen: [],
    runs: [],
    target,
  };
}
export function parseEvent(raw: Buffer) {
  let e;
  try {
    e = JSON.parse(raw.toString("utf8"));
  } catch {
    return;
  }
  if (
    e?.object !== "event" ||
    !validId(e.id) ||
    !validId(e.data?.id) ||
    typeof e.createdAt !== "string" ||
    !Number.isFinite(Date.parse(e.createdAt)) ||
    ![
      "monitor.created",
      "monitor.updated",
      "monitor.deleted",
      "monitor.run.created",
      "monitor.run.completed",
    ].includes(e.type)
  )
    return;
  const monitor = e.type.startsWith("monitor.run.")
    ? e.data.monitorId
    : e.data.id;
  if (!validId(monitor)) return;
  return {
    monitor,
    id: e.id as string,
    type: e.type as string,
    at: e.createdAt as string,
    data: e.data,
  };
}
export type Event = NonNullable<ReturnType<typeof parseEvent>>;
export function ingest(feed: Feed, e: Event) {
  if (e.monitor !== feed.id || feed.seen.includes(e.id)) return false;
  feed.seen = [e.id, ...feed.seen].slice(0, 512);
  const d = e.data;
  if (!e.type.startsWith("monitor.run.")) {
    const updated = Date.parse(d.updatedAt) || Date.parse(e.at);
    if (e.type === "monitor.deleted") {
      feed.status = "deleted";
      feed.target = "";
      feed.next = "";
    } else if (updated >= feed.updated && feed.status !== "deleted")
      Object.assign(feed, initial(d, feed.target), {
        updated,
        seen: feed.seen,
        runs: feed.runs,
      });
    return false;
  }
  if (
    feed.status === "deleted" ||
    e.type !== "monitor.run.completed" ||
    feed.runs.some((r) => r.id === d.id)
  )
    return false;
  const results = Array.isArray(d.output?.results)
    ? d.output.results.filter((x: any) => x && x.hasChange !== false)
    : [];
  const items = results
    .slice(0, 8)
    .map((x: any) => ({
      title: short(x.title),
      // A clipped URL may still open, but point to a different resource.
      url: typeof x.url === "string" && x.url.length <= 650 ? x.url : "",
      excerpt: short(x.summary || x.highlights?.[0] || x.text || x.diff, 240),
    }));
  const content = d.output?.content;
  const summary = short(
    d.failReason ||
      (typeof content === "object" && content
        ? JSON.stringify(content)
        : content),
    1000,
  );
  const entry = {
    id: d.id,
    at: new Date(e.at).toISOString(),
    status: short(d.status, 32),
    count: results.length,
    summary,
    items,
  };
  feed.runs = [entry, ...feed.runs]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 20);
  return entry;
}
// Only an exact, private Telegram binding may opt in. No page text is sent.
export function notifier(session: string, person: string) {
  const q = {
    session,
    person,
    offers: [] as {
      target: string;
      send: (count: number, failed: boolean) => Promise<void>;
    }[],
  };
  channel("forge.exa.telegram.v1").publish(q);
  return q.offers.length === 1 ? q.offers[0] : undefined;
}
export function verify(
  raw: Buffer,
  header: string,
  key: Uint8Array,
  now = Date.now(),
) {
  const m = /^t=(\d{10}),v1=([0-9a-f]{64})$/.exec(header);
  if (!m || Math.abs(now / 1000 - Number(m[1])) > 300) return false;
  return timingSafeEqual(
    createHmac("sha256", key)
      .update(m[1] + ".")
      .update(raw)
      .digest(),
    Buffer.from(m[2], "hex"),
  );
}
export function receiver() {
  let start = 0,
    count = 0;
  return async (
    req: HttpRequest,
    accept: (event: Event, bytes: Buffer, sig: string) => Promise<boolean>,
  ): Promise<HttpResponse> => {
    const now = Date.now();
    if (now - start >= 60000) {
      start = now;
      count = 0;
    }
    if (++count > 240) return { kind: "error", status: 429 };
    const sig = req.headers.get("Exa-Signature") ?? "";
    if (
      req.headers.get("Exa-Webhook-Format") !== format ||
      !/^t=\d{10},v1=[a-f0-9]{64}$/.test(sig)
    )
      return { kind: "error", status: 401 };
    const parts: Uint8Array[] = [];
    for await (const part of req.body(1048576)) parts.push(part);
    const bytes = Buffer.concat(parts),
      event = parseEvent(bytes);
    if (!event) return { kind: "error", status: 400 };
    try {
      return (await accept(event, bytes, sig))
        ? { kind: "json", value: { received: true } }
        : { kind: "error", status: 401 };
    } catch {
      return { kind: "error", status: 503 };
    }
  };
}
export async function managed(
  input: Request,
  key: string,
  origin: string | undefined,
  save: (m: any, secret: string) => Promise<void>,
  signal?: AbortSignal,
  send: typeof fetch = fetch,
) {
  const fail = (status: string) => ({ status, json: "" });
  if (!input.confirm) return fail("Explicit confirmation required");
  if (!origin?.startsWith("https://"))
    return fail("Configure a public HTTPS address in Pi Roam first");
  let data;
  try {
    data = JSON.parse(input.json || "{}");
  } catch {
    return fail("Invalid JSON");
  }
  if (
    !data?.body ||
    typeof data.body !== "object" ||
    Array.isArray(data.body) ||
    Object.hasOwn(data.body, "webhook")
  )
    return fail("Supply a monitor body without a webhook");
  data.body.webhook = { url: new URL(hookPath, origin).href };
  // Internal only: consume the one-time signing secret before any response reaches the caller.
  const result = await run(
    { operation: "createMonitor", json: JSON.stringify(data), confirm: true },
    key,
    true,
    send,
    signal,
  );
  if (result.status !== "ok") return result;
  const m = JSON.parse(result.json);
  try {
    if (
      !validId(m?.id) ||
      typeof m.webhookSecret !== "string" ||
      !m.webhookSecret
    )
      throw Error();
    await save(m, m.webhookSecret);
    return {
      status: "ok",
      json: JSON.stringify({
        id: m.id,
        status: m.status,
        nextRunAt: m.nextRunAt,
        delivery: "Pi Roam",
      }),
    };
  } catch {
    return fail(
      "Remote monitor may be active but local setup failed. Check listMonitors and pause it before retrying.",
    );
  }
}
