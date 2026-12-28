import { tool } from "./tools.tsx";
import { ButtonLink } from "@earendil-works/elanor-react";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  CodingRailSections,
  type RailModel,
} from "@earendil-works/pi-roam/v1/web/coding";
import { exa, Availability, visible, labels } from "./plugin.ts";
import type { Feed } from "./monitor.ts";
import { type ReactNode, useEffect, useRef, useState } from "react";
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
import { panelDraft, privateResponse } from "./core.ts";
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
function names(test: (op: (typeof operations)[number]) => boolean) {
  return operations.filter(test).map((o) => o.name);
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
  Websets: names((o) => o.name.startsWith("websets-")),
  Monitors: names((o) => o.path.startsWith("/monitors")),
  Batches: names((o) => o.path.startsWith("/batches")),
  More: names(
    (o) => o.path.startsWith("/websets/") && !o.name.startsWith("websets-"),
  ),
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
function link(href: string, title: string) {
  return (
    <a href={href} rel="noreferrer" target="_blank">
      {title} ↗
    </a>
  );
}
function button(label: string, onClick: () => void, disabled?: boolean) {
  return (
    <button onClick={onClick} disabled={disabled}>
      {label}
    </button>
  );
}
function select(
  label: string | undefined,
  value: string,
  change: (value: string) => void,
  options: string[],
  display = (s: string) => s,
) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      {options.map((k) => (
        <option key={k} value={k}>
          {display(k)}
        </option>
      ))}
    </select>
  );
}
function checkbox(
  label: string,
  checked: boolean,
  change: (value: boolean) => void,
) {
  return (
    <label>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => change(e.target.checked)}
      />{" "}
      {label}
    </label>
  );
}
function numberField(
  label: string,
  value: number,
  change: (value: number) => void,
  min: number,
  max: number,
) {
  return (
    <label>
      {label}{" "}
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        required
        onChange={(e) => change(+e.target.value)}
      />
    </label>
  );
}

type Delivery = "local" | "telegram" | "external";
function useSimpleForm(
  name: string,
  delivery: Delivery,
  setDelivery: (d: Delivery) => void,
  telegramReady?: boolean,
) {
  const [q, setQuery] = useState(""),
    [mode, setMode] = useState("auto"),
    [count, setCount] = useState(5),
    [category, setCategory] = useState(""),
    [since, setSince] = useState(""),
    [domains, setDomains] = useState(""),
    [effort, setEffort] = useState("medium"),
    [summary, setSummary] = useState(false),
    [extractMode, setExtractMode] = useState("text"),
    [fresh, setFresh] = useState(false),
    [characters, setCharacters] = useState(10000),
    [focus, setFocus] = useState(""),
    [webhook, setWebhook] = useState(""),
    [period, setPeriod] = useState("1d");

  const results = () => numberField("Results", count, setCount, 1, 50);
  let placeholder = "What do you want to find?";
  let controls: ReactNode, filters: ReactNode;
  let params;
  switch (name) {
    case "search": {
      const dated = !["company", "people"].includes(category);
      controls = (
        <>
          {select("Depth", mode, setMode, [
            "auto",
            "lite",
            "deep-lite",
            "deep",
          ])}
          {select(
            "Category",
            category,
            setCategory,
            [
              "",
              "news",
              "publication",
              "company",
              "people",
              "personal site",
              "financial report",
            ],
            (k) => k || "All sources",
          )}
          {results()}
        </>
      );
      filters = (
        <details open={!!(since || domains)}>
          <summary>Source filters</summary>
          <div className={styles.row}>
            <input
              placeholder="Domains, separated by commas"
              value={domains}
              onChange={(e) => setDomains(e.target.value)}
            />
            {dated && (
              <label>
                Since{" "}
                <input
                  type="date"
                  value={since}
                  onChange={(e) => setSince(e.target.value)}
                />
              </label>
            )}
          </div>
        </details>
      );
      params = (query: string) => ({
        body: {
          query,
          type: mode,
          numResults: count,
          category: category || undefined,
          contents: { highlights: { maxCharacters: 1200 } },
          includeDomains: domains.trim()
            ? domains.trim().split(/[,\s]+/)
            : undefined,
          startPublishedDate: since && dated ? since + "T00:00:00Z" : undefined,
        },
      });
      break;
    }
    case "getContents":
      placeholder = "Paste page URLs, one per line";
      controls = (
        <>
          {select(
            "Extract format",
            extractMode,
            setExtractMode,
            ["text", "highlights", "summary"],
            pretty,
          )}
          {extractMode !== "summary" &&
            numberField("Characters", characters, setCharacters, 100, 50000)}
          {extractMode !== "text" && (
            <input
              placeholder="Optional focus"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
            />
          )}
          {checkbox("Fresh crawl", fresh, setFresh)}
        </>
      );
      params = (text: string) => ({
        body: {
          urls: text.split(/\s+/),
          text:
            extractMode === "text" ? { maxCharacters: characters } : undefined,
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
      });
      break;
    case "findSimilar":
      placeholder = "Enter a public URL";
      controls = results();
      params = (url: string) => ({
        body: { url, numResults: count, contents: { highlights: true } },
      });
      break;
    case "answer":
      params = (query: string) => ({ body: { query } });
      break;
    case "createAgentRun":
      placeholder = "Describe your research goal and desired output…";
      controls = (
        <label>
          Effort{" "}
          {select(undefined, effort, setEffort, [
            "auto",
            "minimal",
            "low",
            "medium",
            "high",
            "xhigh",
            "ultra",
          ])}
        </label>
      );
      params = (query: string) => ({ body: { query, effort } });
      break;
    case "websets-create":
    case "websets-preview":
      placeholder = "Which companies, people or sources should Exa find?";
      controls = results();
      params = (query: string) => ({
        ...(name === "websets-preview" ? { query: { search: true } } : {}),
        body: { search: { query, count } },
      });
      break;
    case "createMonitor": {
      const external = delivery === "external";
      controls = (
        <>
          {checkbox("Summarize", summary, setSummary)}
          {!external &&
            telegramReady &&
            checkbox("Telegram alerts", delivery === "telegram", (on) =>
              setDelivery(on ? "telegram" : "local"),
            )}
          {checkbox("External webhook", external, (on) =>
            setDelivery(on ? "external" : "local"),
          )}
          {external && (
            <input
              type="url"
              required
              placeholder="Public HTTPS webhook URL"
              value={webhook}
              onChange={(e) => setWebhook(e.target.value)}
            />
          )}
          {select("Interval", period, setPeriod, ["1h", "6h", "1d", "7d"])}
        </>
      );
      params = (query: string) => ({
        body: {
          search: { query },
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
      });
      break;
    }
    default:
      return;
  }
  return {
    params: () => params(q.trim()),
    fields: (
      <>
        <textarea
          rows={3}
          aria-label="Query"
          placeholder={placeholder}
          required
          value={q}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className={styles.row}>{controls}</div>
        {filters}
      </>
    ),
  };
}

function Workbench({ held }: Props) {
  const use = held.can.use,
    configure = held.can.configure,
    connected = held.data.connected;
  const action = useAction(use),
    settings = useAction(configure),
    secret = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("search"),
    [id, setId] = useState(""),
    [raw, setRaw] = useState(false),
    [draft, edit] = useState(""),
    [out, show] = useState<any>(null),
    [status, report] = useState(""),
    [busy, lock] = useState(false),
    [config, toggle] = useState(false);
  const group = Object.keys(groups).find((g) => groups[g].includes(name))!;
  const op = operations.find((o) => o.name === name)!;
  const [inbox, setInbox] = useState<Inbox>(),
    [selected, selectMonitor] = useState(""),
    [rev, refresh] = useState(0),
    [delivery, setDelivery] = useState<Delivery>("local");
  const simple = useSimpleForm(
    name,
    delivery,
    setDelivery,
    inbox?.telegramReady,
  );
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
  function openMonitor(id: string) {
    setInbox(undefined);
    selectMonitor(id);
  }
  const call =
    use &&
    ((operation: string, payload: unknown, confirm: boolean) =>
      action.run((ctx) =>
        use.call({ operation, json: json(payload), confirm }, ctx),
      ));
  async function alerts(m: LocalMonitor) {
    if (
      !call ||
      !confirm(
        m.telegram
          ? "Disable Telegram alerts?"
          : "Send result counts and failure alerts to the paired private Telegram chat?",
      )
    )
      return;
    lock(true);
    try {
      const r = await call("alerts", { id: m.id, enabled: !m.telegram }, true);
      if (r.kind === "done" && r.value.status === "ok") refresh((n) => n + 1);
      else report("Alert change failed");
    } finally {
      lock(false);
    }
  }
  const advancedOnly =
    (!!op.fields && !simple) || /\{(?:webset|monitor|runId)\}/.test(op.path);
  const active = raw || advancedOnly;
  function choose(n: string, value = "", request = panelDraft(n, value)) {
    setName(n);
    setDelivery("local");
    setId(value);
    setRaw(false);
    edit(json(request));
    show(null);
    report("");
  }
  const needsId = op.path.includes("{id}");
  function params() {
    if (simple) return simple.params();
    return needsId ? { path: { id: id.trim() } } : {};
  }
  async function connect(drop = false) {
    if (!configure || busy) return;
    const key = secret.current?.value.trim() || "";
    if (!drop && !key) return;
    if (
      (drop || connected) &&
      !confirm(
        drop
          ? "Disconnect? This clears local history and webhook keys. Remote jobs keep running."
          : "Replace this key? Local monitor history and webhook keys will be erased. Remote jobs keep running.",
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
        openMonitor("");
        refresh((n) => n + 1);
      }
    } finally {
      lock(false);
    }
  }
  async function run() {
    if (!call || !connected || busy) return;
    let payload;
    try {
      payload = active ? JSON.parse(draft) : params();
    } catch {
      report("Please check your JSON.");
      return;
    }
    const local = name === "createMonitor" && !payload?.body?.webhook;
    if (local && delivery === "telegram")
      payload = { ...payload, telegram: true };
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
      const r = await call(local ? "subscribe" : name, payload, op.confirm);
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
          setDelivery((current) =>
            current === "telegram" ? "local" : current,
          );
        }
        refresh((n) => n + 1);
      }
    } catch {
      report("No response. Check Exa before retrying.");
    } finally {
      lock(false);
    }
  }
  function monitorCard(m: LocalMonitor) {
    const pause = m.status === "active";
    return (
      <article key={m.id}>
        <div className={styles.row}>
          <b>{m.name}</b>
          <small>
            {m.status} · {m.period || "Manual"}
          </small>
        </div>
        <small>
          Last delivery: {stamp(m.last)} · Next (last reported): {stamp(m.next)}
        </small>
        <div className={styles.row}>
          {!m.runs && button("View history", () => openMonitor(m.id))}
          {m.status !== "deleted" && (
            <>
              {(m.telegram || inbox?.telegramReady) &&
                button(m.telegram ? "Telegram: On" : "Telegram: Off", () =>
                  alerts(m),
                )}
              {button("Check remote", () => choose("getMonitor", m.id))}
              {["paused", "active"].includes(m.status) &&
                button(pause ? "Prepare pause" : "Prepare resume", () =>
                  choose("updateMonitor", m.id, {
                    path: { id: m.id },
                    body: { status: pause ? "paused" : "active" },
                  }),
                )}
              {button("Prepare delete", () => choose("deleteMonitor", m.id))}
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
                  {u ? link(u.href, i.title || u.hostname) : i.title}
                  <br />
                  {i.excerpt}
                </p>
              );
            })}
          </details>
        ))}
      </article>
    );
  }
  const sensitive = privateResponse(name);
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
            button(
              "● Key saved · Settings",
              () => toggle(!config),
              busy || !configure,
            )
          ) : (
            <small>○ Not connected</small>
          )}
        </header>
        {(!connected || config) && (
          <section className={styles.box}>
            <h3>Connect your Exa account</h3>
            <p>
              Use a dedicated{" "}
              {link("https://dashboard.exa.ai/api-keys", "Exa API key")}. Stored
              in Pi’s encrypted vault. This session’s agents can spend credits
              and access Exa data. Only connect in a trusted private session.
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
                  {selected && button("All monitors", () => openMonitor(""))}{" "}
                  {button("Refresh", () => refresh((n) => n + 1))}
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
                      ? `USD ${inbox.usage.usd.toFixed(4)} across ${inbox.usage.calls} requests`
                      : "none yet"}{" "}
                    (not a bill)
                  </small>
                  {!inbox.monitors.length && (
                    <p>
                      No managed monitors yet. Create one below or use List
                      Monitors for remote jobs.
                    </p>
                  )}
                  {inbox.monitors.map(monitorCard)}
                </>
              )}
            </section>
          )}
          <section className={styles.box}>
            <div className={styles.row}>
              {select("Operation", name, choose, groups[group], pretty)}
              {!advancedOnly &&
                button(raw ? "Simple" : "Advanced JSON", () => {
                  if (!raw) edit(json(params()));
                  setRaw(!raw);
                })}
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
                simple.fields
              ) : needsId ? (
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
                      delivery !== "external" &&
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
                url(out.resultsUrl)?.protocol === "https:" &&
                link(out.resultsUrl, "Download JSONL")}
              {!sensitive &&
                button("Export JSON", () => {
                  const href = URL.createObjectURL(
                    new Blob([json(out)], { type: "application/json" }),
                  );
                  const a = document.createElement("a");
                  a.href = href;
                  a.download = "exa-" + name + ".json";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(href), 30000);
                })}
              {button("Clear", () => show(null))}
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
                  <h3>{u ? link(u.href, title) : title}</h3>
                  {String(
                    v?.summary ??
                      v?.highlights?.join?.("\n") ??
                      v?.text ??
                      v?.query ??
                      "",
                  ).slice(0, 3000)}
                  {typeof v?.id === "string" && follow[name] && (
                    <div>
                      {button(
                        pretty(follow[name]) + " →",
                        () => choose(follow[name], v.id),
                        busy,
                      )}
                    </div>
                  )}
                </article>
              );
            })}
            {sensitive && (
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
          {link("https://exa.ai/docs", "API docs")} ·{" "}
          {link("https://dashboard.exa.ai", "Usage")} · Results stay in this
          view until cleared or closed.
        </footer>
      </div>
    </div>
  );
}
