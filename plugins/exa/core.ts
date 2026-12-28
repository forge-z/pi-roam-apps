import { operations, template } from "./catalog.ts";
// Advanced forms read only the JSON draft, not the simple ID field.
export function panelDraft(operation: string, id: string) {
  const draft = template(operation);
  const keys = Object.keys(draft.path ?? {});
  if (id && draft.path && keys.length === 1) draft.path[keys[0]] = id;
  return draft;
}
export type Request = { operation: string; json?: string; confirm?: boolean };
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
export const error = (status: string) => ({ status, json: "" });
export const privateResponse = (name: string) =>
  ["createMonitor", "webhooks-create", "imports-create"].includes(name);
export function prepare(input: Request) {
  const op = operations.find((o) => o.name === input.operation);
  if (!op) throw Error("Unknown operation");
  if (op.confirm && input.confirm !== true)
    throw Error("Explicit confirmation required");
  let values;
  try {
    values = JSON.parse(input.json || "{}");
  } catch {
    throw Error("Invalid JSON");
  }
  if (
    !record(values) ||
    Object.keys(values).some(
      (k) => !["path", "query", "body", "beta"].includes(k),
    )
  )
    throw Error("Use {path, query, body, beta}");
  const { path = {}, query = {}, body, beta } = values;
  if (
    !record(path) ||
    !record(query) ||
    Object.keys(path).some((k) => !op.path.includes("{" + k + "}"))
  )
    throw Error("Invalid parameters");
  const url = new URL(
    "https://api.exa.ai" +
      op.path.replace(/\{(\w+)\}/g, (_, name) => {
        const id = path[name];
        if (
          typeof id !== "string" ||
          !/^[-a-zA-Z0-9_:][\w.:-]{0,199}$/.test(id)
        )
          throw Error("Missing or invalid " + name);
        return encodeURIComponent(id);
      }),
  );
  for (const [k, v] of Object.entries(query)) {
    if (!op.params.split(" ").includes(k) || !k)
      throw Error("Unknown query parameter");
    if (k === "metadata" && record(v)) {
      for (const [field, value] of Object.entries(v)) {
        if (!/^[\w.-]+$/.test(field) || typeof value !== "string")
          throw Error("Invalid metadata filter");
        url.searchParams.append("metadata[" + field + "]", value);
      }
      continue;
    }
    for (const item of Array.isArray(v) ? v : [v]) {
      if (!["number", "string", "boolean"].includes(typeof item))
        throw Error("Invalid query value");
      url.searchParams.append(k, String(item));
    }
  }
  if (op.fields ? !record(body) : body !== undefined)
    throw Error(op.fields ? "A JSON body is required" : "No body allowed");
  if (record(body) && body.stream)
    throw Error("Choose JSON output instead of streaming");
  if (
    beta !== undefined &&
    (typeof beta !== "string" || !/^[-a-zA-Z0-9,]{1,160}$/.test(beta))
  )
    throw Error("Invalid beta feature");
  return {
    url,
    method: op.method,
    body: JSON.stringify(body),
    beta: op.path.startsWith("/batches")
      ? "batches-2026-06-06"
      : (beta as string | undefined),
  };
}
export async function run(
  input: Request,
  key: string,
  person: boolean,
  send: typeof fetch = fetch,
  signal?: AbortSignal,
) {
  let request;
  try {
    request = prepare(input);
  } catch (e) {
    return error((e as Error).message);
  }
  if (privateResponse(input.operation) && !person)
    return error("Use the panel for one-time credentials");
  const { url, method, body, beta } = request;
  try {
    const res = await send(url, {
      method,
      redirect: "error",
      headers: {
        "x-api-key": key,
        accept: "application/json",
        ...(body ? { "content-type": "application/json" } : {}),
        ...(beta ? { "Exa-Beta": beta } : {}),
      },
      body,
      signal: AbortSignal.any([
        AbortSignal.timeout(120000),
        ...(signal ? [signal] : []),
      ]),
    });
    if (!res.ok) {
      await res.body?.cancel();
      return error(
        (
          {
            400: "Check request fields",
            401: "Invalid API key",
            402: "Insufficient credits",
            403: "Access denied",
            404: "Not found",
            409: "Conflict",
            422: "Check request fields",
            429: "Rate limit reached",
          } as Record<number, string>
        )[res.status]?.concat(" · ", String(res.status)) ??
          "Exa HTTP " + res.status,
      );
    }
    let text = "";
    const decoder = new TextDecoder();
    const reader = res.body?.getReader();
    let bytes = 0;
    while (reader) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 3_000_000) {
        await reader.cancel();
        return error("Response too large. Check job status before retrying.");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const value = JSON.parse(text || "{}");
    const json = JSON.stringify(value, (k, v) =>
      !person &&
      /^(secret|webhookSecret|apiKey|uploadUrl|downloadUrl|resultsUrl|signedUrl|authorization|token)$/i.test(
        k,
      )
        ? "[private]"
        : v,
    ).replaceAll(key, "[redacted]");
    if (json.length > (person ? 800000 : 70000))
      return error(
        "Response too large. Check job status or reduce the result count.",
      );
    return { status: "ok", json };
  } catch {
    return error("Exa response unavailable. Check job status before retrying.");
  }
}
