import { useState } from "react";
import { defineFacet, type SessionId } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, useMe } from "@earendil-works/pi-roam/v1/web";
import {
  composerPart,
  type ComposerButtonProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { ask } from "./plugin.ts";
import { Panel } from "./contract.ts";
import css from "./web.module.css";
export default defineFacet((_, self) =>
  composerPart(self, {
    slot: "below",
    part: ask.id("question"),
    component: Question,
  }),
);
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
  const hold = useHeld(Panel, { session }, read);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const action = useAction(api);
  const [busy, set] = useState("");
  const [error, warn] = useState("");
  const card = hold.kind === "ready" ? hold.held.data.card : null;
  if (!api || !card || card.main !== main) return null;
  const { id, question, choices, language } = card;
  const pt = language === "pt-BR";
  const pick = async (index: number) => {
    if (busy === id) return;
    set(id);
    const r = await action.overlap((ctx) => api.pick({ id, index }, ctx));
    if (r.kind !== "done" || !r.value) warn(id);
  };
  return (
    <section className={css.card} aria-live="polite" aria-label="Pi Ask">
      <small>
        Pi Ask ·{" "}
        {pt
          ? "Escolha uma opção · Não autoriza ações · 2 min"
          : "Clarification only, not approval · 2 min"}
      </small>
      <strong>
        <bdi>{question}</bdi>
      </strong>
      <div>
        {choices.map((label, i) => (
          <button
            type="button"
            disabled={busy === id}
            key={i}
            onClick={() => void pick(i)}
          >
            <bdi>{label}</bdi>
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={busy === id}
        onClick={() => void pick(-1)}
      >
        {pt ? "Pular" : "Skip"}
      </button>
      {error === id && (
        <small role="alert">
          {pt
            ? "Escolha não confirmada. Confira a conversa."
            : "Choice not confirmed. Check the conversation."}
        </small>
      )}
    </section>
  );
}
