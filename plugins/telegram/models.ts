import {
  THINKING_LEVELS,
  type ModelChoice,
} from "@earendil-works/pi-roam/v1/harness";
import type { Pi } from "./bridge.ts";
export type Selection = {
  expected: string;
  provider: string;
  model: string;
  effort?: string;
};
export type Catalog = {
  current: ModelChoice | null;
  version: string;
  levels: string[];
  providers: {
    id: string;
    name: string;
    models: { id: string; name: string }[];
  }[];
};
// Same level filters as pi-ai: null disables a level, xhigh/max require explicit support.
export function levelsFor(model: {
  reasoning: boolean;
  thinkingLevelMap?: Record<string, unknown>;
}) {
  if (!model.reasoning) return ["off"] as const;
  return THINKING_LEVELS.filter((level) => {
    const v = model.thinkingLevelMap?.[level];
    return v !== null && (!["max", "xhigh"].includes(level) || v !== undefined);
  });
}
type Entry = [string, string];
// Routes only live in the existing expiring panel; Telegram receives random button IDs.
export async function modelPage(
  pi: Pi,
  route: string,
  row: (...items: Entry[]) => void,
) {
  const cut = route.indexOf("|");
  const page = cut < 0 ? route : route.slice(0, cut),
    data = route.slice(cut + 1);
  const pick: Selection | undefined =
    page === "select" ? JSON.parse(data) : undefined;
  const result = await pi.models?.(pick).catch(() => undefined);
  if (!result || typeof result === "string") {
    row(["← Menu", "menu"]);
    return result || "Model settings unavailable.";
  }
  const { current, version, levels, providers } = result;
  const summary = `Model: ${current?.model ?? "Not set"}\nThinking: ${current?.thinking ?? "—"}`;
  if (pick) {
    row(["Model", "model"], ["Thinking", "thinking"]);
    row(["← Menu", "menu"]);
    return "Pi Roam · Session settings\n\n" + summary;
  }
  if (page === "thinking") {
    if (current && levels.length > 1)
      for (const effort of levels)
        row([
          (effort === current.thinking ? "✓ " : "") + effort,
          "select|" +
            JSON.stringify({
              expected: version,
              provider: current.provider,
              model: current.model,
              effort,
            }),
        ]);
    else row(["Choose model", "model"]);
    row(["← Menu", "menu"]);
    return (
      "Pi Roam · Thinking\n\n" +
      summary +
      (levels.length > 1 ? "" : "\nNo adjustable effort for this model.")
    );
  }
  const [provider, offset]: [string | undefined, number] =
    cut >= 0 ? JSON.parse(data) : [undefined, 0];
  const source =
    providers.length === 1
      ? providers[0]
      : providers.find((p) => p.id === provider);
  const entries: Entry[] = source
    ? source.models.map((m) => [
        (current?.provider === source.id && current.model === m.id
          ? "✓ "
          : "") + m.name,
        "select|" +
          JSON.stringify({
            expected: version,
            provider: source.id,
            model: m.id,
          }),
      ])
    : providers.map((p) => [
        (p.id === current?.provider ? "✓ " : "") + p.name,
        "model|" + JSON.stringify([p.id, 0]),
      ]);
  for (const item of entries.slice(offset, offset + 8)) row(item);
  const nav: Entry[] = [];
  const go = (start: number) => "model|" + JSON.stringify([source?.id, start]);
  if (offset) nav.push(["← Previous", go(offset - 8)]);
  if (offset + 8 < entries.length) nav.push(["Next →", go(offset + 8)]);
  if (nav.length) row(...nav);
  if (source && providers.length > 1) row(["← Providers", "model"]);
  row(["← Menu", "menu"]);
  return `Pi Roam · ${source?.name ?? "Providers"}\n\n${summary}\n${entries.length ? `Choose ${source ? "model" : "provider"} · ${1 + offset / 8}/${Math.ceil(entries.length / 8)}` : "No models available."}`;
}
