import type { Pi, Transport } from "./bridge.ts";
type Ask = (data: object) => any;
type Review = {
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
) {
  const r = ask({ op: "rows" })?.find((row: { id: number }) => row.id === id);
  if (!r?.remaining || !r.paused || r.target || !api.controls || !live())
    return false;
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
  const schedule = `${mode}${once ? "" : ` · ${r.clock}`} · ${r.zone}\n${pt ? "Início" : "Start"}: ${start} · ${r.remaining}×`;
  const question = pt
    ? "Posso ativar esta tarefa de IA?"
    : "Activate this AI task?";
  const warning = pt
    ? "Usa o modelo e as ferramentas da conversa principal. Pode gerar custos. Envia o resultado aqui."
    : "Uses the main conversation’s model and tools. May incur charges. Sends results here.";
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
    card.live() &&
    now() < card.until &&
    ask({
      op: activate ? "enableTask" : "rejectTask",
      id,
      target: main,
      snapshot,
      inline: true,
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
