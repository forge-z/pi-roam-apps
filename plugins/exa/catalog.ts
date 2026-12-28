// Exa public OpenAPI paths, v2.0.0. Keep the operation order used by the panel.
function get(name: string, path: string, params = "") {
  return { name, method: "GET", path, params, fields: "", confirm: false };
}
function post(name: string, path: string, fields = "", params = "") {
  const confirm = ![
    "search",
    "answer",
    "getContents",
    "findSimilar",
    "websets-preview",
  ].includes(name);
  return { name, method: "POST", path, params, fields, confirm };
}
function patch(name: string, path: string, fields: string) {
  return { name, method: "PATCH", path, params: "", fields, confirm: true };
}
function remove(name: string, path: string) {
  return {
    name,
    method: "DELETE",
    path,
    params: "",
    fields: "",
    confirm: true,
  };
}

const monitor = "/monitors/{id}";
const monitorFields =
  "search trigger outputSchema metadata webhook urls instructions";
const agentRun = "/agent/runs/{id}";
const batch = "/batches/{id}";
const websets = "/websets/v0/websets";
const webset = websets + "/{id}";
const nested = websets + "/{webset}";
const searches = nested + "/searches";
const enrichments = nested + "/enrichments";
const enrichmentFields = "description format options metadata";
const items = nested + "/items";
const monitorRuns = "/websets/v0/monitors/{monitor}/runs";
const events = "/websets/v0/events";

function collection(
  name: "monitors" | "imports" | "webhooks",
  create: string,
  update = create,
  params = "cursor limit",
) {
  const path = "/websets/v0/" + name;
  const item = path + "/{id}";
  return [
    post(name + "-create", path, create),
    get(name + "-list", path, params),
    get(name + "-get", item),
    patch(name + "-update", item, update),
    remove(name + "-delete", item),
  ];
}

export const operations = [
  post(
    "search",
    "/search",
    "includeDomains excludeDomains startPublishedDate endPublishedDate numResults moderation contents query additionalQueries type category userLocation compliance outputSchema objective userIdentifier systemPrompt decisions stream startCrawlDate endCrawlDate includeText excludeText context",
  ),
  post(
    "getContents",
    "/contents",
    "urls ids text highlights summary livecrawl maxAgeHours snapshotAsOf",
  ),
  post(
    "answer",
    "/answer",
    "query stream text model systemPrompt userLocation outputSchema userIdentifier",
  ),
  post(
    "findSimilar",
    "/findSimilar",
    "includeDomains excludeDomains startPublishedDate endPublishedDate numResults contents url category excludeSourceDomain startCrawlDate endCrawlDate includeText excludeText",
  ),
  post("createMonitor", "/monitors", "type url name " + monitorFields),
  get("listMonitors", "/monitors", "type status cursor limit name metadata"),
  post("batchMonitors", "/monitors/batch", "action filter dry_run limit"),
  get("getMonitor", monitor),
  patch("updateMonitor", monitor, "type url name status " + monitorFields),
  remove("deleteMonitor", monitor),
  post("triggerMonitor", monitor + "/trigger"),
  get("listRuns", monitor + "/runs", "cursor limit"),
  get("getRun", monitor + "/runs/{runId}", "limit cursor hasChange"),
  post(
    "createAgentRun",
    "/agent/runs",
    "query systemPrompt effort input outputSchema previousRunId metadata dataSources budget userIdentifier browse",
  ),
  get("listAgentRuns", "/agent/runs", "limit cursor"),
  get("getAgentRun", agentRun),
  remove("deleteAgentRun", agentRun),
  post("cancelAgentRun", agentRun + "/cancel"),
  post("stopAgentRun", agentRun + "/stop"),
  get("listAgentRunEvents", agentRun + "/events", "limit cursor"),
  post("createBatch", "/batches", "requests metadata"),
  get("listBatches", "/batches", "cursor limit status"),
  get("getBatch", batch),
  remove("deleteBatch", batch),
  post("cancelBatch", batch + "/cancel"),
  get("teams-me-get", "/websets/v0/teams/me"),
  post(
    "websets-create",
    websets,
    "title search import enrichments exclude externalId metadata",
  ),
  get("websets-list", websets, "cursor limit search"),
  get("websets-get", webset, "expand"),
  post("websets-update", webset, "metadata title"),
  remove("websets-delete", webset),
  post("websets-cancel", webset + "/cancel"),
  post(
    "websets-searches-create",
    searches,
    "count query entity criteria maxPeoplePerCompany exclude scope recall behavior metadata",
  ),
  get("websets-searches-get", searches + "/{id}"),
  post("websets-searches-cancel", searches + "/{id}/cancel"),
  post("websets-enrichments-create", enrichments, enrichmentFields),
  patch("websets-enrichments-update", enrichments + "/{id}", enrichmentFields),
  get("websets-enrichments-get", enrichments + "/{id}"),
  remove("websets-enrichments-delete", enrichments + "/{id}"),
  post("websets-enrichments-cancel", enrichments + "/{id}/cancel"),
  get("websets-items-get", items + "/{id}"),
  remove("websets-items-delete", items + "/{id}"),
  get("websets-items-list", items, "cursor limit sourceId"),
  post("websets-preview", websets + "/preview", "search", "search"),
  ...collection(
    "monitors",
    "websetId cadence behavior metadata",
    "metadata status cadence behavior",
    "cursor limit websetId",
  ),
  get("monitors-runs-list", monitorRuns),
  get("monitors-runs-get", monitorRuns + "/{id}"),
  ...collection(
    "imports",
    "size count title format metadata entity csv",
    "metadata title",
  ),
  ...collection("webhooks", "events url metadata"),
  get(
    "webhooks-attempts-list",
    "/websets/v0/webhooks/{id}/attempts",
    "cursor limit eventType successful",
  ),
  get("events-list", events, "cursor limit types createdBefore createdAfter"),
  get("events-get", events + "/{id}"),
];
export function template(name: string) {
  const op = operations.find((o) => o.name === name)!;
  const path = Object.fromEntries(
    [...op.path.matchAll(/\{(\w+)\}/g)].map((m) => [m[1], ""]),
  );
  const prompt = { query: "" };
  const results = { numResults: 5, contents: { highlights: true } };
  const websetSearch = { ...prompt, count: 10 };
  const samples: Record<string, object> = {
    search: { ...prompt, type: "auto", ...results },
    getContents: { urls: [], text: { maxCharacters: 6000 } },
    findSimilar: { url: "", ...results },
    answer: prompt,
    createAgentRun: { ...prompt, effort: "medium" },
    createBatch: {
      requests: [
        { customId: "one", method: "POST", url: "/search", body: prompt },
      ],
    },
    createMonitor: {
      search: prompt,
      trigger: { type: "interval", period: "1d" },
      webhook: { url: "" },
    },
    updateMonitor: { status: "paused" },
    "websets-preview": { search: prompt },
    "websets-create": { search: websetSearch },
    "websets-update": { title: "" },
    "websets-searches-create": websetSearch,
    "websets-enrichments-create": { description: "" },
    "webhooks-create": { events: [], url: "" },
  };
  return {
    ...(Object.keys(path).length ? { path } : {}),
    ...(op.params ? { query: {} } : {}),
    ...(op.fields ? { body: samples[name] ?? {} } : {}),
  };
}
