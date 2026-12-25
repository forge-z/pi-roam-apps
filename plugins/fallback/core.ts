// Pi AI can render an ordinary 429 as a ChatGPT usage limit. Do not trust that hint.
export function exhausted(detail?: string) {
  if (!detail || detail.length > 4096) return false;
  const text = detail.trim();
  if (
    /^(Monthly usage limit reached\.?|Monthly Google AI Ultra allowance reached\.?|GoUsageLimitError|FreeUsageLimitError|usage_limit_reached|subscription_sharing_usage_limit_exceeded)$/i.test(
      text,
    )
  )
    return true;
  try {
    const body = text
      .replace(/^429:?[ ]*/, " ")
      .split("\nCheck your ChatGPT usage:")[0]!;
    const e = JSON.parse(body)?.error;
    return [
      "usage_limit_reached",
      "subscription_sharing_usage_limit_exceeded",
      "GoUsageLimitError",
      "FreeUsageLimitError",
    ].includes(e?.code ?? e?.type);
  } catch {
    return false;
  }
}

// Only a signed-in person or the private bridge's owner-tagged single text.
// The bridge author and request key are host metadata, never message text.
export function interactive(
  a:
    | { kind: string; person?: string; plugin?: string; name: string }
    | undefined,
  owner: string,
  request?: string,
) {
  if (a?.kind === "person") return a.person === owner;
  if (a?.kind !== "plugin" || a.plugin !== "forge.telegram") return false;
  const m = /^Telegram (\d+)\/(\d+) @([^: ]+):\d+$/.exec(a.name);
  return (
    !!m &&
    m[3] === owner &&
    request === `inputs:plugin:forge.telegram:telegram:${m[1]}:${m[2]}`
  );
}
