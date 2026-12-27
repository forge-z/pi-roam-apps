import { tool } from "./tools.tsx";
import { ButtonLink } from "@earendil-works/elanor-react";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  CodingRailSections,
  type RailModel,
} from "@earendil-works/pi-roam/v1/web/coding";
import { exa, Availability, visible, labels } from "./plugin.ts";
import type { Feed } from "./monitor.ts";
import { useEffect, useRef, useState } from "react";
import {
  ThingsList,
  defineFacet,
  type SessionId,
  type WorkspaceId,
  type IdOf,
  Translations,
} from "@earendil-works/pi-roam/v1";
import {
  useHeld,
  useLinks,
  usePageView,
  thingPage,
  type ThingViewProps,
  useAction,
} from "@earendil-works/pi-roam/v1/web";
import { Destination, Panel, view } from "./contract.ts";
import { operations } from "./catalog.ts";
import { panelDraft } from "./core.ts";
import styles from "./web.module.css";
// One transparent mark for the sidebar, tab and workbench header.
function ExaLogo() {
  return (
    <svg
      className={styles.logo}
      width="1em"
      height="1em"
      viewBox="0 0 400 400"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M173 10H227L400 284 384 330 214 390H186L16 330 0 284Z M172 80 182 83V228L65 268 59 260Z M228 80 341 260 335 268 218 228V83Z M194 262H206L321 303V313L205 354H195L78 313V303Z"
      />
    </svg>
  );
}
export default defineFacet((_, self) => {
  thingPage(self, Panel, {
    title: labels.message("name"),
    icon: ExaLogo,
    views: [
      {
        id: view,
        title: labels.message("view"),
        area: "main",
        component: Page,
        read: ["connected"],
      },
    ],
  });
  self.contribute(CodingRailSections, [tool(exa.id("shortcut"), 4, Shortcut)]);
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: ExaLogo,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
});
function useAvailable(workspace: WorkspaceId | undefined) {
  const found = useHeld(
    ThingsList,
    workspace ? { workspace, kind: Availability.name, from: "" } : undefined,
    ["list"],
  );
  return found.kind === "ready" && found.held.data.list.rows.some(visible);
}
function Shortcut({ model }: { model: RailModel }) {
  const page = usePageView();
  if (
    !useAvailable(
      page.kind === "app" ? page.path.at(-1)?.workspace : undefined,
    ) ||
    page.kind !== "app" ||
    page.path.at(-1)?.kind !== SessionWorkspace.name
  )
    return null;
  return (
    <SessionShortcut model={model} path={page.path.map((p) => p.workspace)} />
  );
}
function SessionShortcut({
  model,
  path,
}: {
  model: RailModel;
  path: Parameters<RailModel["sessionThings"]>[1];
}) {
  const session = path.at(-1)!;
  const level = model.sessionThings(
    session,
    path,
    model.source.useThings(session),
    model.source.useGrouping(),
  );
  if (level.kind !== "ready") return null;
  const panels = level.content.filter(
    (row) => row.thingKind === Panel.name && row.letIn && !row.hidden,
  );
  if (!panels.length)
    return <DefaultShortcut key={session} session={session as SessionId} />;
  return panels.map((row) => (
    <ButtonLink
      key={row.thing}
      hierarchy="tertiary"
      iconStart={<ExaLogo />}
      href={model.linkOf(row)}
    >
      {panels.length === 1 ? "Exa" : row.name}
    </ButtonLink>
  ));
}
const none = [] as const;
function DefaultShortcut({ session }: { session: SessionId }) {
  const links = useLinks(),
    hold = useHeld(Destination, { session }, none);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const { overlap } = useAction(api);
  const [target, setTarget] = useState<{
    workspace: WorkspaceId;
    thing: IdOf<typeof Panel>;
  }>();
  useEffect(() => {
    let current = true;
    setTarget(undefined);
    if (api)
      void overlap((ctx) => api.resolve({}, ctx)).then((result) => {
        if (current && result.kind === "done") setTarget(result.value.target);
      });
    return () => {
      current = false;
    };
  }, [api, overlap]);
  if (!useAvailable(target?.workspace) || !api || !target) return null;
  return (
    <ButtonLink
      hierarchy="tertiary"
      iconStart={<ExaLogo />}
      href={links.href({ kind: "thing", ...target })}
    >
      Exa
    </ButtonLink>
  );
}
type Props = ThingViewProps<typeof Panel, ["connected"]>;
function Page(props: Props) {
  return useAvailable(props.workspace) ? (
    <Workbench key={props.thing} {...props} />
  ) : null;
}
const groups: Record<string, string[]> = {
  Search: ["search", "answer", "findSimilar"],
  Extract: ["getContents"],
  Agent: [
    "createAgentRun",
    "listAgentRuns",
    "getAgentRun",
    "listAgentRunEvents",
    "stopAgentRun",
    "cancelAgentRun",
    "deleteAgentRun",
  ],
  Websets: operations
    .filter((o) => o.name.startsWith("websets-"))
    .map((o) => o.name),
  Monitors: operations
    .filter((o) => o.path.startsWith("/monitors"))
    .map((o) => o.name),
  Batches: operations
    .filter((o) => o.path.startsWith("/batches"))
    .map((o) => o.name),
  More: operations
    .filter(
      (o) => o.path.startsWith("/websets/") && !o.name.startsWith("websets-"),
    )
    .map((o) => o.name),
};
const pretty = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("-", " ")
    .replace(/^./, (c) => c.toUpperCase());
const follow: Record<string, string> = {
  createAgentRun: "getAgentRun",
  listAgentRuns: "getAgentRun",
  createBatch: "getBatch",
  listBatches: "getBatch",
  listMonitors: "getMonitor",
  createMonitor: "getMonitor",
  "websets-list": "websets-items-list",
  "websets-create": "websets-items-list",
  "websets-get": "websets-items-list",
};
const json = (v: unknown) => JSON.stringify(v, null, 2);
function url(s: unknown) {
  try {
    const link = new URL(String(s));
    if (
      ["https:", "http:"].includes(link.protocol) &&
      !link.username &&
      !link.password
    )
      return link;
  } catch {}
  return undefined;
}
type LocalMonitor = Omit<Feed, "target" | "seen" | "runs"> & {
  telegram: boolean;
  last?: string;
  runs?: Feed["runs"];
};
type Inbox = {
  monitors: LocalMonitor[];
  usage?: { calls: number; usd: number };
  telegramReady: boolean;
  webhookReady: boolean;
};
const stamp = (s?: string) => (s ? new Date(s).toLocaleString() : "—");
function Workbench({ held }: Props) {
  const use = held.can.use,
    configure = held.can.configure,
    connected = held.data.connected;
  const action = useAction(use),
    settings = useAction(configure),
    secret = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState("Search"),
    [name, setName] = useState("search"),
    [q, query] = useState(""),
    [mode, setMode] = useState("auto"),
    [count, setCount] = useState(5),
    [category, filter] = useState(""),
    [since, start] = useState(""),
    [domains, limit] = useState(""),
    [effort, setEffort] = useState("medium"),
    [id, setId] = useState(""),
    [raw, setRaw] = useState(false),
    [draft, edit] = useState(""),
    [out, show] = useState<any>(null),
    [status, report] = useState(""),
    [busy, lock] = useState(false),
    [config, toggle] = useState(false);
  const op = operations.find((o) => o.name === name)!;
  const simple = [
    "search",
    "answer",
    "findSimilar",
    "getContents",
    "createAgentRun",
    "websets-create",
    "websets-preview",
    "createMonitor",
  ].includes(name);
  const [inbox, setInbox] = useState<Inbox>(),
    [selected, selectMonitor] = useState(""),
    [rev, refresh] = useState(0),
    [notify, notifications] = useState(false),
    [external, custom] = useState(false),
    [summary, summarize] = useState(false),
    [extractMode, extract] = useState("text"),
    [fresh, crawl] = useState(false),
    [characters, resize] = useState(10000),
    [focus, focusOn] = useState("");
  const reading = useAction(use);
  useEffect(() => {
    if (!connected || group !== "Monitors" || !use) {
      setInbox(undefined);
      return;
    }
    let stale = false;
    void reading
      .overlap((ctx) =>
        use.call({ operation: "feed", json: json({ id: selected }) }, ctx),
      )
      .then((r) => {
        if (stale) return;
        if (r.kind === "done" && r.value.status === "ok")
          setInbox(JSON.parse(r.value.json));
        else report("Local feed unavailable");
      });
    return () => {
      stale = true;
    };
  }, [connected, group, reading.overlap, selected, rev]);
  async function alerts(m: LocalMonitor) {
    if (
      !use ||
      !confirm(
        m.telegram
          ? "Disable Telegram alerts?"
          : "Send result counts and failure alerts to the paired private Telegram chat?",
      )
    )
      return;
    lock(true);
    try {
      const r = await action.run((ctx) =>
        use.call(
          {
            operation: "alerts",
            json: json({ id: m.id, enabled: !m.telegram }),
            confirm: true,
          },
          ctx,
        ),
      );
      if (r.kind === "done" && r.value.status === "ok") refresh((n) => n + 1);
      else report("Alert change failed");
    } finally {
      lock(false);
    }
  }
  const [webhook, setWebhook] = useState(""),
    [period, setPeriod] = useState("1d");
  const advancedOnly =
    (!!op.fields && !simple) || /\{(?:webset|monitor|runId)\}/.test(op.path);
  const active = raw || advancedOnly;
  function choose(n: string, value = "") {
    setName(n);
    notifications(false);
    custom(false);
    setGroup(Object.keys(groups).find((g) => groups[g].includes(n))!);
    setId(value);
    setRaw(false);
    edit(json(panelDraft(n, value)));
    show(null);
    report("");
  }
  function params() {
    const text = q.trim();
    switch (name) {
      case "search":
        return {
          body: {
            query: text,
            type: mode,
            numResults: count,
            category: category || undefined,
            contents: { highlights: { maxCharacters: 1200 } },
            includeDomains: domains.trim()
              ? domains.trim().split(/[,\s]+/)
              : undefined,
            startPublishedDate:
              since && !["company", "people"].includes(category)
                ? since + "T00:00:00Z"
                : undefined,
          },
        };
      case "getContents":
        return {
          body: {
            urls: text.split(/\s+/),
            text:
              extractMode === "text"
                ? { maxCharacters: characters }
                : undefined,
            highlights:
              extractMode === "highlights"
                ? { maxCharacters: characters, query: focus || undefined }
                : undefined,
            summary:
              extractMode === "summary"
                ? focus
                  ? { query: focus }
                  : true
                : undefined,
            maxAgeHours: fresh ? 0 : undefined,
          },
        };
      case "findSimilar":
        return {
          body: {
            url: text,
            numResults: count,
            contents: { highlights: true },
          },
        };
      case "answer":
        return { body: { query: text } };
      case "createAgentRun":
        return { body: { query: text, effort } };
      case "websets-create":
      case "websets-preview":
        return {
          ...(name === "websets-preview" ? { query: { search: true } } : {}),
          body: { search: { query: text, count } },
        };
      case "createMonitor":
        return {
          body: {
            search: { query: text },
            trigger: { type: "interval", period },
            webhook: external ? { url: webhook } : undefined,
            outputSchema: summary
              ? {
                  type: "text",
                  description:
                    "Summarize new developments concisely in the query language.",
                }
              : undefined,
          },
        };
      default:
        return op.path.includes("{id}") ? { path: { id: id.trim() } } : {};
    }
  }
  async function connect(drop = false) {
    if (!configure || busy) return;
    const key = secret.current?.value.trim() || "";
    if (!drop && !key) return;
    if (
      drop &&
      !confirm(
        "Disconnect? This clears local history and webhook keys. Remote jobs keep running.",
      )
    )
      return;
    if (
      !drop &&
      connected &&
      !confirm(
        "Replace this key? Local monitor history and webhook keys will be erased. Remote jobs keep running.",
      )
    )
      return;
    if (secret.current) secret.current.value = "";
    lock(true);
    report("");
    show(null);
    try {
      const r = await settings.run((ctx) =>
        configure.connect({ key: drop ? "" : key }, ctx),
      );
      const s = r.kind === "done" ? r.value : "Connection failed";
      report(
        s === "ok"
          ? drop
            ? "Disconnected"
            : "Key saved · Run a search to verify."
          : s,
      );
      if (s === "ok") {
        toggle(false);
        selectMonitor("");
        setInbox(undefined);
        refresh((n) => n + 1);
      }
    } finally {
      lock(false);
    }
  }
  async function run() {
    if (!use || !connected || busy) return;
    let payload;
    try {
      payload = active ? JSON.parse(draft) : params();
    } catch {
      report("Please check your JSON.");
      return;
    }
    const local = name === "createMonitor" && !payload?.body?.webhook;
    if (local && notify) payload = { ...payload, telegram: true };
    if (
      op.confirm &&
      !confirm(
        `${local ? "Recurring monitor · share Pi public callback with Exa" : ""} ${pretty(name)} on Exa? This can spend credits or change account data.\n\n${json(payload).slice(0, 800)}`,
      )
    )
      return;
    lock(true);
    report("");
    show(null);
    try {
      const r = await action.run((ctx) =>
        use.call(
          {
            operation: local ? "subscribe" : name,
            json: json(payload),
            confirm: op.confirm,
          },
          ctx,
        ),
      );
      if (r.kind !== "done") {
        report("Request interrupted. Check remote status before retrying.");
        return;
      }
      if (r.value.status !== "ok") report(r.value.status);
      else {
        const data = JSON.parse(r.value.json);
        show(data);
        if (local) {
          selectMonitor(data.id);
          notifications(false);
        }
        refresh((n) => n + 1);
      }
    } catch {
      report("No response. Check Exa before retrying.");
    } finally {
      lock(false);
    }
  }
  const list =
    [
      out?.results,
      out?.citations,
      out?.data,
      out?.runs,
      out?.items,
      out?.batches,
      out?.monitors,
      out?.websets,
      Array.isArray(out) ? out : null,
    ].find(Array.isArray) ?? (out?.id ? [out] : []);
  const answer =
    out?.answer ?? out?.output?.text ?? out?.output?.content ?? out?.output;

  return (
    <div className={styles.root}>
      <div className={styles.shell}>
        <header>
          <strong>
            <ExaLogo /> Exa
          </strong>
          {connected ? (
            <button
              disabled={busy || !configure}
              onClick={() => toggle(!config)}
            >
              ● Key saved · Settings
            </button>
          ) : (
            <small>○ Not connected</small>
          )}
        </header>
        {(!connected || config) && (
          <section className={styles.box}>
            <h3>Connect your Exa account</h3>
            <p>
              Use a dedicated{" "}
              <a
                href="https://dashboard.exa.ai/api-keys"
                target="_blank"
                rel="noreferrer"
              >
                Exa API key ↗
              </a>
              . Stored in Pi’s encrypted vault. This session’s agents can spend
              credits and access Exa data. Only connect in a trusted private
              session.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void connect();
              }}
            >
              <input
                ref={secret}
                type="password"
                aria-label="Exa API key"
                autoComplete="off"
                placeholder="API key"
                required
                minLength={12}
                maxLength={512}
              />
              <button className={styles.go} disabled={busy || !configure}>
                {connected ? "Replace" : "Save key"}
              </button>
              {connected && (
                <button
                  type="button"
                  onClick={() => connect(true)}
                  disabled={busy}
                >
                  Disconnect
                </button>
              )}
            </form>
          </section>
        )}
        <fieldset disabled={busy || !use}>
          <nav>
            {Object.keys(groups).map((g) => (
              <button
                key={g}
                aria-pressed={group === g}
                onClick={() => choose(groups[g][0])}
              >
                {g}
              </button>
            ))}
          </nav>
          {group === "Monitors" && connected && (
            <section className={styles.box}>
              <div className={styles.row}>
                <b>Pi inbox</b>
                <div>
                  {selected && (
                    <button
                      onClick={() => {
                        selectMonitor("");
                        setInbox(undefined);
                      }}
                    >
                      All monitors
                    </button>
                  )}{" "}
                  <button onClick={() => refresh((n) => n + 1)}>Refresh</button>
                </div>
              </div>
              {inbox && (
                <>
                  <small>
                    {inbox.webhookReady
                      ? "Public callback configured · verify delivery after creation"
                      : "Public HTTPS address required for local delivery"}{" "}
                    · Reported API costs:{" "}
                    {inbox.usage
                      ? "USD " +
                        inbox.usage.usd.toFixed(4) +
                        " across " +
                        inbox.usage.calls +
                        " requests"
                      : "none yet"}{" "}
                    (not a bill)
                  </small>
                  {!inbox.monitors.length && (
                    <p>
                      No managed monitors yet. Create one below or use List
                      Monitors for remote jobs.
                    </p>
                  )}
                  {inbox.monitors.map((m) => (
                    <article key={m.id}>
                      <div className={styles.row}>
                        <b>{m.name}</b>
                        <small>
                          {m.status} · {m.period || "Manual"}
                        </small>
                      </div>
                      <small>
                        Last delivery: {stamp(m.last)} · Next (last reported):{" "}
                        {stamp(m.next)}
                      </small>
                      <div className={styles.row}>
                        {!m.runs && (
                          <button
                            onClick={() => {
                              setInbox(undefined);
                              selectMonitor(m.id);
                            }}
                          >
                            View history
                          </button>
                        )}
                        {m.status !== "deleted" && (
                          <>
                            {(m.telegram || inbox.telegramReady) && (
                              <button onClick={() => alerts(m)}>
                                Telegram: {m.telegram ? "On" : "Off"}
                              </button>
                            )}
                            <button onClick={() => choose("getMonitor", m.id)}>
                              Check remote
                            </button>
                            {["paused", "active"].includes(m.status) && (
                              <button
                                onClick={() => {
                                  choose("updateMonitor", m.id);
                                  edit(
                                    json({
                                      path: { id: m.id },
                                      body: {
                                        status:
                                          m.status === "active"
                                            ? "paused"
                                            : "active",
                                      },
                                    }),
                                  );
                                }}
                              >
                                {m.status === "active"
                                  ? "Prepare pause"
                                  : "Prepare resume"}
                              </button>
                            )}
                            <button
                              onClick={() => choose("deleteMonitor", m.id)}
                            >
                              Prepare delete
                            </button>
                          </>
                        )}
                      </div>
                      {m.runs?.length === 0 && <p>Waiting for a signed run.</p>}
                      {m.runs?.map((r) => (
                        <details key={r.id} open={r === m.runs?.[0]}>
                          <summary>
                            {stamp(r.at)} · {r.status} · {r.count} results
                          </summary>
                          <p>{r.summary}</p>
                          {r.items.map((i, k) => {
                            const u = url(i.url);
                            return (
                              <p key={k}>
                                {u ? (
                                  <a
                                    href={u.href}
                                    rel="noreferrer"
                                    target="_blank"
                                  >
                                    {i.title || u.hostname} ↗
                                  </a>
                                ) : (
                                  i.title
                                )}
                                <br />
                                {i.excerpt}
                              </p>
                            );
                          })}
                        </details>
                      ))}
                    </article>
                  ))}
                </>
              )}
            </section>
          )}
          <section className={styles.box}>
            <div className={styles.row}>
              <select
                aria-label="Operation"
                value={name}
                onChange={(e) => choose(e.target.value)}
              >
                {groups[group].map((n) => (
                  <option key={n} value={n}>
                    {pretty(n)}
                  </option>
                ))}
              </select>
              {!advancedOnly && (
                <button
                  onClick={() => {
                    if (!raw) edit(json(params()));
                    setRaw(!raw);
                  }}
                >
                  {raw ? "Simple" : "Advanced JSON"}
                </button>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run();
              }}
              className={styles.stack}
            >
              {active ? (
                <>
                  <small>
                    {op.method} {op.path}
                  </small>
                  {op.params && <small>Query: {op.params}</small>}
                  {op.fields && <small>Body: {op.fields}</small>}
                  <textarea
                    aria-label="JSON request"
                    rows={9}
                    spellCheck={false}
                    value={draft}
                    onChange={(e) => edit(e.target.value)}
                    required
                  />
                </>
              ) : simple ? (
                <>
                  <textarea
                    rows={3}
                    aria-label="Query"
                    placeholder={
                      name === "getContents"
                        ? "Paste page URLs, one per line"
                        : name === "findSimilar"
                          ? "Enter a public URL"
                          : group === "Agent"
                            ? "Describe your research goal and desired output…"
                            : group === "Websets"
                              ? "Which companies, people or sources should Exa find?"
                              : "What do you want to find?"
                    }
                    required
                    value={q}
                    onChange={(e) => query(e.target.value)}
                  />
                  <div className={styles.row}>
                    {name === "search" && (
                      <>
                        <select
                          aria-label="Depth"
                          value={mode}
                          onChange={(e) => setMode(e.target.value)}
                        >
                          {["auto", "lite", "deep-lite", "deep"].map((k) => (
                            <option key={k}>{k}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Category"
                          value={category}
                          onChange={(e) => filter(e.target.value)}
                        >
                          <option value="">All sources</option>
                          {[
                            "news",
                            "publication",
                            "company",
                            "people",
                            "personal site",
                            "financial report",
                          ].map((k) => (
                            <option key={k}>{k}</option>
                          ))}
                        </select>
                      </>
                    )}
                    {[
                      "search",
                      "findSimilar",
                      "websets-create",
                      "websets-preview",
                    ].includes(name) && (
                      <label>
                        Results{" "}
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={count}
                          required
                          onChange={(e) => setCount(+e.target.value)}
                        />
                      </label>
                    )}
                    {name === "createAgentRun" && (
                      <label>
                        Effort{" "}
                        <select
                          value={effort}
                          onChange={(e) => setEffort(e.target.value)}
                        >
                          {[
                            "auto",
                            "minimal",
                            "low",
                            "medium",
                            "high",
                            "xhigh",
                            "ultra",
                          ].map((k) => (
                            <option key={k}>{k}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {name === "getContents" && (
                      <>
                        <select
                          aria-label="Extract format"
                          value={extractMode}
                          onChange={(e) => extract(e.target.value)}
                        >
                          {["text", "highlights", "summary"].map((x) => (
                            <option key={x} value={x}>
                              {pretty(x)}
                            </option>
                          ))}
                        </select>
                        {extractMode !== "summary" && (
                          <label>
                            Characters{" "}
                            <input
                              type="number"
                              min={100}
                              max={50000}
                              required
                              value={characters}
                              onChange={(e) => resize(+e.target.value)}
                            />
                          </label>
                        )}
                        {extractMode !== "text" && (
                          <input
                            placeholder="Optional focus"
                            value={focus}
                            onChange={(e) => focusOn(e.target.value)}
                          />
                        )}
                        <label>
                          <input
                            type="checkbox"
                            checked={fresh}
                            onChange={(e) => crawl(e.target.checked)}
                          />{" "}
                          Fresh crawl
                        </label>
                      </>
                    )}
                    {name === "createMonitor" && (
                      <>
                        <label>
                          <input
                            type="checkbox"
                            checked={summary}
                            onChange={(e) => summarize(e.target.checked)}
                          />{" "}
                          Summarize
                        </label>
                        {!external && inbox?.telegramReady && (
                          <label>
                            <input
                              type="checkbox"
                              checked={notify}
                              onChange={(e) => notifications(e.target.checked)}
                            />{" "}
                            Telegram alerts
                          </label>
                        )}
                        <label>
                          <input
                            type="checkbox"
                            checked={external}
                            onChange={(e) => {
                              custom(e.target.checked);
                              notifications(false);
                            }}
                          />{" "}
                          External webhook
                        </label>
                        {external && (
                          <input
                            type="url"
                            required
                            placeholder="Public HTTPS webhook URL"
                            value={webhook}
                            onChange={(e) => setWebhook(e.target.value)}
                          />
                        )}
                        <select
                          aria-label="Interval"
                          value={period}
                          onChange={(e) => setPeriod(e.target.value)}
                        >
                          {["1h", "6h", "1d", "7d"].map((k) => (
                            <option key={k}>{k}</option>
                          ))}
                        </select>
                      </>
                    )}
                  </div>
                  {name === "search" && (
                    <details open={!!(since || domains)}>
                      <summary>Source filters</summary>
                      <div className={styles.row}>
                        <input
                          placeholder="Domains, separated by commas"
                          value={domains}
                          onChange={(e) => limit(e.target.value)}
                        />
                        {!["company", "people"].includes(category) && (
                          <label>
                            Since{" "}
                            <input
                              type="date"
                              value={since}
                              onChange={(e) => start(e.target.value)}
                            />
                          </label>
                        )}
                      </div>
                    </details>
                  )}
                </>
              ) : op.path.includes("{id}") ? (
                <input
                  required
                  aria-label="Resource ID"
                  placeholder="Resource ID"
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                />
              ) : null}
              <div className={styles.row}>
                <small>
                  {op.confirm
                    ? "Review before confirming · May incur charges"
                    : "Exa API · Usage limits apply"}
                </small>
                <button
                  className={styles.go}
                  disabled={
                    !connected ||
                    busy ||
                    (name === "createMonitor" &&
                      !active &&
                      !external &&
                      !inbox?.webhookReady)
                  }
                >
                  {busy ? "Working…" : pretty(name) + " ↗"}
                </button>
              </div>
            </form>
          </section>
        </fieldset>
        <div role="status">{status}</div>
        {out && (
          <section>
            <div className={styles.row}>
              <h3>
                {String(
                  out.status ??
                    (list.length ? `${list.length} results` : "Response"),
                )}
              </h3>
              {out.costDollars?.total != null && (
                <small>
                  Reported cost · USD {String(out.costDollars.total)}
                </small>
              )}
              {name === "getBatch" &&
                url(out.resultsUrl)?.protocol === "https:" && (
                  <a href={out.resultsUrl} target="_blank" rel="noreferrer">
                    Download JSONL ↗
                  </a>
                )}
              {!["createMonitor", "webhooks-create", "imports-create"].includes(
                name,
              ) && (
                <button
                  onClick={() => {
                    const href = URL.createObjectURL(
                      new Blob([json(out)], { type: "application/json" }),
                    );
                    const a = document.createElement("a");
                    a.href = href;
                    a.download = "exa-" + name + ".json";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(href), 30000);
                  }}
                >
                  Export JSON
                </button>
              )}
              <button onClick={() => show(null)}>Clear</button>
            </div>
            {answer && (
              <article>
                {typeof answer === "string" ? answer : json(answer)}
              </article>
            )}
            {list.map((v: any, i: number) => {
              const u = url(v?.url ?? v?.properties?.url);
              const title = String(
                v?.title ??
                  v?.name ??
                  u?.hostname ??
                  v?.id ??
                  `Result ${i + 1}`,
              );
              return (
                <article key={i}>
                  <small>
                    {i + 1} · {u?.hostname}{" "}
                    {String(v?.publishedDate ?? v?.status ?? "")}
                  </small>
                  <h3>
                    {u ? (
                      <a href={u.href} rel="noreferrer" target="_blank">
                        {title} ↗
                      </a>
                    ) : (
                      title
                    )}
                  </h3>
                  {String(
                    v?.summary ??
                      v?.highlights?.join?.("\n") ??
                      v?.text ??
                      v?.query ??
                      "",
                  ).slice(0, 3000)}
                  {typeof v?.id === "string" && follow[name] && (
                    <div>
                      <button
                        disabled={busy}
                        onClick={() => choose(follow[name], v.id)}
                      >
                        {pretty(follow[name])} →
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
            {["createMonitor", "webhooks-create", "imports-create"].includes(
              name,
            ) && (
              <p>
                Private response. Save any one-time secret or upload URL
                securely before clearing.
              </p>
            )}
            <details open={!list.length && !answer}>
              <summary>Full response · JSON</summary>
              <pre>{json(out)}</pre>
            </details>
          </section>
        )}
        <footer>
          <a href="https://exa.ai/docs" target="_blank" rel="noreferrer">
            API docs ↗
          </a>{" "}
          ·{" "}
          <a href="https://dashboard.exa.ai" target="_blank" rel="noreferrer">
            Usage ↗
          </a>{" "}
          · Results stay in this view until cleared or closed.
        </footer>
      </div>
    </div>
  );
}
