import type { Pi, Transport } from "./bridge.ts";
type Ask = (data: object) => any;
type Review = {
  isolated: boolean;
  window: boolean;
  main: string;
  id: number;
  snapshot: string;
  until: number;
  yes: string;
  no: string;
  pt: boolean;
  live: () => boolean;
};
// Independent of the menu and other proposals. Never persist callback capabilities.
const pending = new WeakMap<Transport, Map<number, Review>>();
const weekdays: Record<string, string> = {
  mon: "Segunda",
  tue: "Terça",
  wed: "Quarta",
  thu: "Quinta",
  fri: "Sexta",
  sat: "Sábado",
  sun: "Domingo",
};
export async function offerReview(
  api: Transport,
  ask: Ask,
  main: string,
  id: number,
  pt: boolean,
  live: () => boolean,
  launch = false,
) {
  const r = ask({ op: "rows" })?.find((row: { id: number }) => row.id === id);
  if (!r?.remaining || !r.paused || r.target || !api.controls || !live())
    return false;
  const window = r.mode === "window";
  const once = r.mode === "em";
  const mode = once
    ? pt
      ? "Uma vez"
      : "Once"
    : r.mode === "diario"
      ? pt
        ? "Todos os dias"
        : "Daily"
      : r.mode === "uteis"
        ? pt
          ? "Segunda a sexta"
          : "Weekdays"
        : pt
          ? weekdays[r.mode]
          : r.mode.toUpperCase();
  const start = new Date(r.due).toLocaleString(pt ? "pt-BR" : "en-GB", {
    timeZone: r.zone,
    dateStyle: "short",
    timeStyle: "short",
  });
  const schedule = window
    ? windowLabel(r.clock, pt) +
      " · " +
      r.zone +
      "\n" +
      (pt ? "Início" : "Start") +
      ": " +
      start +
      " · " +
      r.remaining +
      (pt ? " execuções no total" : " total runs")
    : `${mode}${once ? "" : ` · ${r.clock}`} · ${r.zone}\n${pt ? "Início" : "Start"}: ${start} · ${r.remaining}×`;
  const question = pt
    ? "Posso ativar esta tarefa de IA?"
    : "Activate this AI task?";
  const isolated =
    launch && ask({ op: "due", features: true }) === "isolated-v1";
  if (window && !isolated) return false;
  const warning = isolated
    ? pt
      ? "Conversa separada a cada execução. Usa o modelo, as ferramentas e o ambiente da sessão. Pode gerar custos. Se não houver nada a relatar, a execução fica só no histórico. Com Pi Memory vinculado, até 3 resultados entregues em 24 h entram na próxima conversa privada."
      : "Fresh conversation per run with session model, tools and workspace. May incur charges. Nothing to report: history only. With linked Pi Memory, up to 3 delivered reports from 24h go to your next private message."
    : pt
      ? "Usa o modelo e as ferramentas da conversa principal. Pode gerar custos. Se não houver nada a relatar, a execução fica só no histórico."
      : "Uses the main conversation’s model and tools. May incur charges. Nothing to report: history only.";
  const yes = "a:" + crypto.randomUUID(),
    no = "a:" + crypto.randomUUID();
  const message = await api.controls(
    `${question} #${id}\n\n${r.body}\n\n${schedule}\n${warning}`,
    [
      [
        { text: pt ? "✅ Ativar" : "✅ Activate", callback_data: yes },
        { text: pt ? "❌ Cancelar" : "❌ Cancel", callback_data: no },
      ],
    ],
  );
  if (!message || !live()) return false;
  const cards = pending.get(api) ?? new Map<number, Review>();
  const now = Date.now();
  for (const [key, card] of cards) if (card.until <= now) cards.delete(key);
  if (cards.size >= 16) cards.delete(cards.keys().next().value!);
  cards.set(message, {
    window,
    isolated,
    id,
    main,
    yes,
    no,
    pt,
    live,
    snapshot: JSON.stringify(r),
    until: now + 900000,
  });
  pending.set(api, cards);
  return true;
}
export async function decide(
  api: Transport,
  pi: Pi,
  ask: Ask,
  message: number,
  token: string,
  now: () => number,
  available?: () => Promise<boolean>,
) {
  const cards = pending.get(api),
    card = cards?.get(message);
  if (!card || (token !== card.yes && token !== card.no))
    return api.send("Approval unavailable. Open /menu → Tools → Crons.", true);
  cards!.delete(message);
  const { pt, main, id, snapshot } = card;
  const state = await pi.taskState?.().catch(() => undefined);
  const activate = token === card.yes;
  const ok =
    state?.main === main &&
    (!activate || !available || (await available())) &&
    card.live() &&
    now() < card.until &&
    (!card.isolated ||
      (pi.launch && ask({ op: "due", features: true }) === "isolated-v1")) &&
    ask({
      op: activate ? "enableTask" : "rejectTask",
      id,
      target: main,
      snapshot,
      inline: true,
      isolated: card.isolated,
      window: card.window,
    });
  const status = !ok
    ? pt
      ? "Não foi possível confirmar. Confira /menu → Tools → Crons."
      : "Not confirmed. Check /menu → Tools → Crons."
    : activate
      ? pt
        ? "Ativada"
        : "Activated"
      : pt
        ? "Proposta cancelada"
        : "Proposal cancelled";
  await api.controls?.(`Cron #${id} · ${status}`, [], message);
}

export function windowLabel(clock: string, pt = false) {
  const [range, step] = clock.split("/");
  const [a, b] = range!
    .split("-")
    .map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
  const minutes = parseInt(step!, 10),
    slots = 1 + (b! - a!) / minutes;
  return pt
    ? `Todos os dias · ${range} · a cada ${minutes} min · até ${slots}/dia`
    : `Daily · ${range} · every ${minutes} min · up to ${slots}/day`;
}
