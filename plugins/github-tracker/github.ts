import {
  MAX_ITEMS,
  MAX_TITLE,
  repository,
  type Item,
  type Report,
} from "./contract.ts";

export const MAX_BYTES = 1_048_576;
const tooLarge = "GitHub’s response exceeds 1 MiB. No results shown.";
const invalid = "Unexpected GitHub response. No results shown.";
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function title(text: string) {
  const clean = text.replace(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, " ").trim();
  const chars = Array.from(clean);
  return chars.length > MAX_TITLE
    ? chars.slice(0, MAX_TITLE).join("") + "…"
    : clean;
}

// GitHub's issues endpoint also returns PRs. Ignore URLs, bodies, author and all other fields.
function project(raw: unknown): Item | undefined {
  if (
    !object(raw) ||
    raw.state !== "open" ||
    typeof raw.title !== "string" ||
    typeof raw.number !== "number" ||
    !Number.isSafeInteger(raw.number) ||
    raw.number < 1 ||
    typeof raw.updated_at !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(raw.updated_at)
  )
    return;
  const updated = Date.parse(raw.updated_at);
  const text = title(raw.title);
  const pr = raw.pull_request !== undefined;
  if (!Number.isFinite(updated) || !text || (pr && !object(raw.pull_request)))
    return;
  return {
    number: raw.number,
    title: text,
    updated,
    kind: pr ? "PR" : "Issue",
    draft: pr && raw.draft === true,
  };
}

async function decode(response: Response): Promise<Item[] | string> {
  if (
    !response.body ||
    !/^application\/(?:json|vnd\.github\+json)(?:;|$)/i.test(
      response.headers.get("content-type") ?? "",
    )
  )
    return invalid;
  if (Number(response.headers.get("content-length")) > MAX_BYTES)
    return tooLarge;
  // Enforce the bound on decoded bytes too, even when the length is absent or compressed.
  const reader = response.body.getReader();
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0,
      text = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) return tooLarge;
      text += decoder.decode(value, { stream: true });
    }
    const data: unknown = JSON.parse(text + decoder.decode());
    if (!Array.isArray(data) || data.length > MAX_ITEMS + 1) return invalid;
    const items: Item[] = [];
    for (const row of data) {
      const item = project(row);
      if (!item || items.some((it) => it.number === item.number))
        return invalid;
      items.push(item);
    }
    return items;
  } catch {
    return invalid;
  } finally {
    reader.releaseLock();
  }
}

/** A single explicit read. No pagination, retries, redirect following, credentials or raw errors. */
export async function readPublic(
  input: string,
  signal?: AbortSignal,
  get = fetch,
): Promise<Report | string> {
  const name = repository(input);
  if (!name) return "Invalid public repository name.";
  const timeout = AbortSignal.timeout(10_000);
  let response: Response | undefined;
  try {
    response = await get(
      `https://api.github.com/repos/${name}/issues?state=open&sort=updated&direction=desc&per_page=${MAX_ITEMS + 1}`,
      {
        method: "GET",
        redirect: "manual",
        credentials: "omit",
        cache: "no-store",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "forge-github-tracker/0.1.0",
        },
      },
    );
    const { status } = response;
    if (response.redirected || (status >= 300 && status < 400))
      return "Redirect refused. Check the repository name or enter its new name.";
    if (status === 403 || status === 429)
      return "GitHub denied access or reached a rate limit. Try again later.";
    if (status === 404 || status === 401)
      return "Not found or not a public repository.";
    if (status !== 200)
      return "GitHub could not serve this request. Try again later.";
    const items = await decode(response);
    timeout.throwIfAborted();
    if (typeof items === "string") return items;
    return {
      name,
      checked: Date.now(),
      more: items.length > MAX_ITEMS,
      items: items.slice(0, MAX_ITEMS),
    };
  } catch {
    return timeout.aborted
      ? "GitHub did not respond within 10 seconds."
      : "Could not reach GitHub. Try again later.";
  } finally {
    if (response?.body) void response.body.cancel().catch(() => {});
  }
}
