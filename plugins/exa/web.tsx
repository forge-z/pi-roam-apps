import { ButtonLink } from "@earendil-works/elanor-react";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  CodingRailSections,
  type RailModel,
} from "@earendil-works/pi-roam/v1/web/coding";
import { exa } from "./plugin.ts";
import { useRef, useState } from "react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  usePageView,
  thingPage,
  type ThingViewProps,
  useAction,
} from "@earendil-works/pi-roam/v1/web";
import { Panel, labels, view } from "./contract.ts";
import { operations, template } from "./catalog.ts";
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
  self.contribute(CodingRailSections, [
    { slot: "header", part: exa.id("shortcut"), order: 3, component: Shortcut },
  ]);
  self.contribute(Translations, labels.translations);
});
function Shortcut({ model }: { model: RailModel }) {
  const page = usePageView();
  if (page.kind !== "app" || page.path.at(-1)?.kind !== SessionWorkspace.name)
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
type Props = ThingViewProps<typeof Panel, ["connected"]>;
function Page(props: Props) {
  return <Workbench key={props.thing} {...props} />;
}
const groups: Record<string, string[]> = {
  Search: ["search", "answer", "getContents", "findSimilar"],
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
  const [webhook, setWebhook] = useState(""),
    [period, setPeriod] = useState("1d");
  const advancedOnly =
    (!!op.fields && !simple) || /\{(?:webset|monitor|runId)\}/.test(op.path);
  const active = raw || advancedOnly;
  function choose(n: string, value = "") {
    const next = operations.find((o) => o.name === n)!;
    setName(n);
    setGroup(Object.keys(groups).find((g) => groups[g].includes(n))!);
    setId(value);
    setRaw(false);
    edit(json(template(next.name)));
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
          body: { urls: text.split(/\s+/), text: { maxCharacters: 10000 } },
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
            webhook: { url: webhook },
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
    if (drop && !confirm("Disconnect this key? Remote jobs will keep running."))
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
      if (s === "ok") toggle(false);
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
    if (
      op.confirm &&
      !confirm(
        `${pretty(name)} on Exa? This can spend credits or change account data.\n\n${json(payload).slice(0, 800)}`,
      )
    )
      return;
    lock(true);
    report("");
    show(null);
    try {
      const r = await action.run((ctx) =>
        use.call(
          { operation: name, json: json(payload), confirm: op.confirm },
          ctx,
        ),
      );
      if (r.kind !== "done") {
        report("Request interrupted. Check remote status before retrying.");
        return;
      }
      if (r.value.status !== "ok") report(r.value.status);
      else show(JSON.parse(r.value.json));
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
                    {name === "createMonitor" && (
                      <>
                        <input
                          type="url"
                          required
                          placeholder="Public HTTPS webhook URL"
                          value={webhook}
                          onChange={(e) => setWebhook(e.target.value)}
                        />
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
                <button className={styles.go} disabled={!connected || busy}>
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
