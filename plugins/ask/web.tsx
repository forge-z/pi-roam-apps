import { useEffect, useState } from "react";
import {
  defineFacet,
  type SessionId,
  Translations,
} from "@earendil-works/pi-roam/v1";
import {
  ChatBubbleIcon,
  CheckRow,
  useAction,
  useHeld,
  useMe,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import {
  composerPart,
  type ComposerButtonProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { ask } from "./plugin.ts";
import { items } from "./core.ts";
import {
  available,
  names,
  Panel,
  Tools,
  type Card,
  type Change,
} from "./contract.ts";
import css from "./web.module.css";

const labels = ask.messages({
  en: {
    title: "Ask",
    note: "Agents can ask the owner to clarify a choice in a private main conversation. A choice never grants approval.",
    choose: "Ask a question with buttons",
    hidden:
      "Ask is disabled here and below. Pending questions close without a choice.",
  },
});

export default defineFacet((_, self) => {
  self.contribute(Translations, labels.translations);
  switchesPage(self, Tools, {
    title: labels.message("title"),
    icon: ChatBubbleIcon,
    makeRow: CheckRow,
    note: labels.message("note"),
    hiddenLine: labels.message("hidden"),
    switches: names,
    labels: { choose: { label: labels.message("choose") } },
  });
  composerPart(self, {
    slot: "below",
    part: ask.id("question"),
    component: Question,
  });
});
function Question({ where }: ComposerButtonProps) {
  const me = useMe();
  return me?.kind === "person" &&
    me.owner &&
    where.session &&
    where.conversation ? (
    <Owner
      key={where.session + ":" + where.conversation}
      session={where.session}
      main={where.conversation}
    />
  ) : null;
}
const read = ["card"] as const;
function Owner({ session, main }: { session: SessionId; main: string }) {
  const tools = useThings(session, { kind: Tools });
  const enabled = tools.kind === "ready" && tools.rows.some(available);
  const hold = useHeld(Panel, enabled ? { session } : undefined, read);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const action = useAction(api);
  const [busy, set] = useState("");
  const [error, warn] = useState("");
  const card = hold.kind === "ready" ? hold.held.data.card : null;
  const expires = card?.expires;
  const [expired, expire] = useState<number>();
  useEffect(() => {
    if (!expires) return;
    const timer = setTimeout(
      () => expire(expires),
      Math.max(0, expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [expires]);
  if (!enabled || !api || !card || card.main !== main || expired === expires)
    return null;
  const { id, question, choices, language, progress } = card;
  const pt = language === "pt-BR";
  const waiting = busy === id;
  const send = async (change: number | Change) => {
    if (waiting) return;
    set(id);
    warn("");
    const r = await action.overlap((ctx) =>
      typeof change === "number"
        ? api.pick({ id, index: change }, ctx)
        : api.edit(change, ctx),
    );
    if (r.kind !== "done" || !r.value) warn(id);
    set((value) => (value === id ? "" : value));
  };
  return (
    <section className={css.card} aria-live="polite" aria-label="Pi Ask">
      <small>
        Pi Ask ·{" "}
        {pt
          ? "Escolha uma opção · Não autoriza ações · 2 min"
          : "Clarification only, not approval · 2 min"}
      </small>
      {progress ? (
        <Group card={card} progress={progress} waiting={waiting} send={send} />
      ) : (
        <>
          <strong>
            <bdi>{question}</bdi>
          </strong>
          <div>
            {choices.map((label, i) => (
              <button
                type="button"
                disabled={waiting}
                key={i}
                onClick={() => void send(i)}
              >
                <bdi>{label}</bdi>
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={waiting}
            onClick={() => void send(-1)}
          >
            {pt ? "Pular" : "Skip"}
          </button>
        </>
      )}
      {error === id && (
        <small role="alert">
          {pt
            ? "Alteração não confirmada. Confira as escolhas atuais."
            : "Change not confirmed. Check the current choices."}
        </small>
      )}
    </section>
  );
}

function Group({
  card,
  progress,
  waiting,
  send,
}: {
  card: Card;
  progress: NonNullable<Card["progress"]>;
  waiting: boolean;
  send: (change: Change) => Promise<void>;
}) {
  const pt = card.language === "pt-BR";
  const { rows, revision } = progress;
  const key = { id: card.id, revision };
  const drafts = rows.flatMap((r, i) =>
    !r.submitted && r.index >= 0 ? [i] : [],
  );
  const count = rows.filter((r) => !r.submitted).length;
  const submit = (items: number[]) => send({ ...key, action: "submit", items });
  return (
    <>
      <strong>
        {pt
          ? `Pendentes: ${count} de ${rows.length}`
          : `Pending: ${count} of ${rows.length}`}
      </strong>
      <small>
        {pt
          ? "Toque para salvar um rascunho privado; toque de novo para limpar. Respostas enviadas ficam fixas. O agente só recebe o conjunto completo."
          : "Choose to save a private draft. Tap again to clear it. Submitted answers are locked. The agent receives only a complete set."}
      </small>
      {items(card).map(({ question, choices }, item) => {
        const row = rows[item]!;
        return (
          <section key={item} className={css.item}>
            <strong>
              {item + 1}. <bdi>{question}</bdi>
            </strong>
            {row.submitted ? (
              <small>
                {pt ? "Enviada" : "Submitted"}: <bdi>{choices[row.index]}</bdi>
              </small>
            ) : (
              <>
                <div role="group" aria-label={question}>
                  {choices.map((label, index) => (
                    <button
                      type="button"
                      key={index}
                      disabled={waiting}
                      aria-pressed={row.index === index}
                      onClick={() =>
                        void send({
                          ...key,
                          action: "save",
                          item,
                          index: row.index === index ? -1 : index,
                        })
                      }
                    >
                      <bdi>{label}</bdi>
                    </button>
                  ))}
                </div>
                {row.index >= 0 && (
                  <div className={css.draft}>
                    <small>{pt ? "Rascunho privado" : "Private draft"}</small>
                    <button
                      type="button"
                      disabled={waiting}
                      onClick={() => void submit([item])}
                    >
                      {pt ? "Enviar resposta" : "Submit answer"}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        );
      })}
      <div>
        {drafts.length > 1 && (
          <button
            type="button"
            disabled={waiting}
            onClick={() => void submit(drafts)}
          >
            {pt ? "Enviar rascunhos" : "Submit drafts"} ({drafts.length})
          </button>
        )}
        <button
          type="button"
          disabled={waiting}
          onClick={() => void send({ ...key, action: "skip" })}
        >
          {pt ? "Pular e descartar tudo" : "Skip and discard all"}
        </button>
      </div>
    </>
  );
}
