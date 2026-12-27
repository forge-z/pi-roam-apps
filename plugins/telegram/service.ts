import { followups } from "./follow.ts";
import { channel } from "node:diagnostics_channel";
import { reminders } from "./agenda.ts";
import {
  checkOptions,
  resolveBindings,
  uuid,
  validAccount,
} from "./options.ts";
import { cleanup } from "./media.ts";
import { startTyping } from "./feedback.ts";
import { constants } from "node:fs";
import { open, rename, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { type BridgeConfig, type Pi, type Checkpoint, step } from "./bridge.ts";
import { transport, ApiError } from "./transport.ts";

export function validate(input: unknown): BridgeConfig[] {
  if (!Array.isArray(input) || input.length > 32)
    throw Error("Expected an array");
  const bots = new Set(),
    sessions = new Set();
  for (const c of input) {
    if (
      !c ||
      typeof c.token !== "string" ||
      !/^\d{4,16}:[A-Za-z0-9_-]{24,128}$/.test(c.token) ||
      !validAccount(c) ||
      typeof c.session !== "string" ||
      !uuid.test(c.session) ||
      (c.topic !== undefined && (!Number.isSafeInteger(c.topic) || c.topic < 1))
    )
      throw Error("Invalid Telegram binding");
    checkOptions(c);
    const bot = c.token.split(":")[0];
    if (bots.has(bot) || sessions.has(c.session))
      throw Error("Duplicate binding");
    bots.add(bot);
    sessions.add(c.session);
  }
  return input;
}
// The setup helper appends to the original file shape. Resolve a separate
// copy for validation so mounted credentials and inherited values stay out.
export async function appendBinding(
  file: unknown,
  binding: BridgeConfig,
  read: (name: string) => Promise<string>,
) {
  let raw: string;
  if (Array.isArray(file)) raw = JSON.stringify([...file, binding]);
  else if (
    file &&
    typeof file === "object" &&
    "bots" in file &&
    Array.isArray(file.bots)
  )
    raw = JSON.stringify({ ...file, bots: [...file.bots, binding] });
  else throw Error("Invalid configuration");
  if (Buffer.byteLength(raw) > 65536) throw Error("Configuration too large");
  validate(await resolveBindings(raw, read));
  return raw;
}

export async function config(file: string) {
  const handle = await open(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const st = await handle.stat();
    if (
      !st.isFile() ||
      (st.mode & 0o077) !== 0 ||
      st.size > 65536 ||
      st.uid !== process.getuid?.()
    )
      throw Error("Unsafe config");
    return await handle.readFile("utf8");
  } finally {
    await handle.close();
  }
}
const missing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === "ENOENT";
export async function journal(dir: string, c: BridgeConfig) {
  const path = join(dir, `${c.token.split(":")[0]}.state.json`);
  const binding = [c.session, c.person, c.user, c.topic ?? 0].join(":");
  const save = async (s: Checkpoint) => {
    const tmp = path + "." + crypto.randomUUID();
    await writeFile(tmp, JSON.stringify({ ...s, binding }), {
      mode: 0o600,
      flag: "wx",
      flush: true,
    });
    await rename(tmp, path);
  };
  async function read(): Promise<Checkpoint> {
    let state;
    try {
      state = JSON.parse(await readFile(path, "utf8"));
    } catch (e) {
      if (!missing(e)) throw e;
    }
    if (!state || state.binding !== binding) {
      const fresh = { offset: 0, since: Math.floor(Date.now() / 1000) + 1 };
      await save(fresh);
      return fresh;
    }
    if (
      !Number.isSafeInteger(state.offset) ||
      !Number.isSafeInteger(state.since)
    )
      throw Error("Invalid state");
    return state;
  }
  return { save, read };
}
// Only the verified listener can answer. Never put a bot token on the bus.
const pairing = channel("forge.telegram.memory.v1");
export function offerPairing(cfg: BridgeConfig, verified: () => boolean) {
  const answer = (message: unknown) => {
    const q = message as { session: string; person: string; matches: string[] };
    if (
      cfg.memory &&
      verified() &&
      q?.session === cfg.session &&
      q.person === cfg.person &&
      Array.isArray(q.matches)
    )
      q.matches.push(cfg.token.split(":")[0] + ":" + cfg.user);
  };
  pairing.subscribe(answer);
  return () => pairing.unsubscribe(answer);
}
async function listen(
  dir: string,
  cfg: BridgeConfig,
  signal: AbortSignal,
  pi: Pi,
  http: typeof fetch,
  unchanged: () => Promise<boolean>,
) {
  const inbox = join(dir, "inbox-" + cfg.token.split(":")[0]);
  const api = transport(cfg, signal, http, inbox);
  let cleaned = 0;
  const store = await journal(dir, cfg);
  let ready = false,
    failures = 0;
  const withdraw = offerPairing(cfg, () => ready && !signal.aborted);
  const follow = followups(
    cfg,
    pi,
    api,
    store.save,
    signal,
    () => ready,
    async () => {
      await api.verify();
      return unchanged();
    },
  );
  const timerStop = new AbortController();
  let timer: Promise<void> | undefined;
  try {
    while (!signal.aborted) {
      try {
        if ((cfg.media || cfg.zip) && Date.now() - cleaned > 60000) {
          await cleanup(inbox);
          cleaned = Date.now();
        }
        if (!ready) {
          await api.verify();
          await api
            .registerCommands()
            .catch(() =>
              console.warn("Pi Telegram: command registration unavailable"),
            );
          await store.read();
          ready = true;
          timer ??= reminders(
            cfg,
            pi,
            api,
            store.read,
            AbortSignal.any([signal, timerStop.signal]),
            () => ready,
          );
          console.info("Pi Telegram: bot verified, polling");
        }
        let stop: (() => void) | undefined;
        const indicate = (on: boolean) => {
          stop?.();
          stop = on ? startTyping((signal) => api.typing(signal)) : undefined;
        };
        try {
          const pending = await step(
            cfg,
            await store.read(),
            store.save,
            api,
            pi,
            Date.now,
            indicate,
            follow,
          );
          while (pending && !signal.aborted && !(await pending.poll()))
            await sleep(1200, undefined, { signal });
        } finally {
          indicate(false);
        }
        failures = 0;
      } catch (e) {
        follow.cancel();
        if (signal.aborted) return;
        const code = e instanceof ApiError ? e.code : "session or state";
        console.warn("Pi Telegram: retrying", code);
        failures = Math.min(6, failures + 1);
        if (code === 401 || code === 409) ready = false;
        await sleep(
          1000 * Math.max(2 ** failures, e instanceof ApiError ? e.delay : 0),
          undefined,
          { signal },
        ).catch(() => {});
      }
    }
  } finally {
    follow.cancel();
    withdraw();
    timerStop.abort();
    await timer;
  }
}
// A fixed, private, server-side config. Absence disables the bridge. Reloading
// first stops and joins old long polls so a bot never has two local consumers.
// Optional account-scoped default for bridge metadata only. Pi Memory still
// requires a separate verified pin and local opt-in in every session.
export async function applyMemoryDefault(
  dir: string,
  bindings: BridgeConfig[],
) {
  let policy;
  try {
    policy = JSON.parse(await config(join(dir, "memory-default.json")));
  } catch {
    return bindings;
  }
  return bindings.map((c) =>
    c.memory === undefined &&
    policy?.person === c.person &&
    policy?.user === c.user
      ? { ...c, memory: true }
      : c,
  );
}
export async function run(
  dir: string,
  signal: AbortSignal,
  make: (c: BridgeConfig, s: AbortSignal) => Pi,
  http: typeof fetch = fetch,
) {
  const readBindings = async () =>
    JSON.stringify(
      await applyMemoryDefault(
        dir,
        await resolveBindings(await config(join(dir, "bots.json")), (name) =>
          readFile(join("/run/secrets", name), "utf8"),
        ),
      ),
    );
  let active: string | undefined;
  let controller = new AbortController();
  let tasks: Promise<void>[] = [];
  const stop = async () => {
    controller.abort();
    await Promise.allSettled(tasks);
    tasks = [];
    active = undefined;
  };
  try {
    while (!signal.aborted) {
      try {
        const raw = await readBindings();
        if (raw !== active) {
          await stop();
          const bindings = validate(JSON.parse(raw));
          controller = new AbortController();
          const combined = AbortSignal.any([controller.signal, signal]);
          active = raw;
          tasks = bindings.map((c) =>
            listen(
              dir,
              c,
              combined,
              make(c, combined),
              http,
              async () => active === raw && (await readBindings()) === raw,
            ).catch(() => {
              if (!combined.aborted) {
                active = undefined;
                console.warn("Pi Telegram: listener stopped");
              }
            }),
          );
        }
      } catch (e) {
        await stop();
        if (!missing(e))
          console.warn(
            "Pi Telegram: check bots.json format, ownership and permissions",
          );
      }
      await sleep(5000, undefined, { signal }).catch(() => {});
    }
  } finally {
    await stop();
  }
}
