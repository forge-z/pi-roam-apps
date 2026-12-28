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
import { isDeepStrictEqual } from "node:util";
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
      !cfg.disabled &&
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
  const verified = () => ready;
  const withdraw = offerPairing(cfg, () => ready && !signal.aborted);
  const check = async () => {
    await api.verify();
    return unchanged();
  };
  const follow = followups(cfg, pi, api, store.save, signal, verified, check);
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
            verified,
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
  allowed?: (session: string) => Promise<boolean>,
) {
  const readBindings = async () => {
    const entries = await resolveBindings(
      await config(join(dir, "bots.json")),
      (name) => readFile(join("/run/secrets", name), "utf8"),
    );
    // Even a paused binding reserves its bot and session. Validate the entire
    // file before deciding which listeners may open a journal or contact Pi.
    const bindings = validate(await applyMemoryDefault(dir, entries));
    // Missing sessions and unavailable access affect only their own listener.
    const admitted = await Promise.all(
      bindings.map(
        async (c) =>
          !c.disabled &&
          (!allowed || (await allowed(c.session).catch(() => false))),
      ),
    );
    return new Map(
      bindings.filter((_, i) => admitted[i]).map((c) => [c.session, c]),
    );
  };
  const active = new Map<
    string,
    {
      cfg: BridgeConfig;
      controller: AbortController;
      task: Promise<void>;
    }
  >();
  // Join all changed listeners before starting replacements, even on a swap.
  // Unrelated bots keep their long polls, menus and in-memory watches.
  const stop = async (keep?: Map<string, BridgeConfig>) => {
    const tasks = [];
    for (const [session, listener] of active) {
      if (isDeepStrictEqual(keep?.get(session), listener.cfg)) continue;
      listener.controller.abort();
      active.delete(session);
      tasks.push(listener.task);
    }
    await Promise.allSettled(tasks);
  };
  try {
    while (!signal.aborted) {
      try {
        const bindings = await readBindings();
        await stop(bindings);
        if (signal.aborted) return;
        for (const [session, cfg] of bindings) {
          if (active.has(session)) continue;
          const controller = new AbortController();
          const combined = AbortSignal.any([controller.signal, signal]);
          const task = listen(
            dir,
            cfg,
            combined,
            make(cfg, combined),
            http,
            async () =>
              isDeepStrictEqual((await readBindings()).get(session), cfg),
          ).catch(() => {
            if (!combined.aborted) {
              active.delete(session);
              console.warn("Pi Telegram: listener stopped");
            }
          });
          active.set(session, { cfg, controller, task });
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
