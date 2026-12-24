import { useState } from "react";
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeld, useAction } from "@earendil-works/pi-roam/v1/web";
import { BotControls, type Choice, type Status } from "./bots.ts";
const none = [] as const;
export function TelegramDefaults({
  workspace,
  pt,
}: {
  workspace: WorkspaceId;
  pt: boolean;
}) {
  const hold = useHeld(BotControls, { session: workspace as SessionId }, none);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const action = useAction(api);
  const [state, set] = useState<Status>();
  const [error, failed] = useState(false);
  const [busy, lock] = useState(false);
  const l = (en: string, br: string) => (pt ? br : en);
  if (!api) return null;
  async function change(choice: Choice) {
    if (!api || busy) return;
    if (
      choice === "enable" &&
      !confirm(
        l(
          "Enable private memory for ALL current and future verified bots on this Telegram account? Each bot gets its own separate memory.",
          "Ativar memória privada para TODOS os bots verificados atuais e futuros desta conta do Telegram? Cada bot terá memória separada.",
        ),
      )
    )
      return;
    if (
      (choice === "clear" || choice === "erase") &&
      !confirm(
        choice === "erase"
          ? l(
              "Disable and delete all inherited bot memories?",
              "Desativar e apagar todas as memórias herdadas dos bots?",
            )
          : l(
              "Delete inherited memory for this bot?",
              "Apagar a memória herdada deste bot?",
            ),
      )
    )
      return;
    lock(true);
    failed(false);
    try {
      const result = await action.run((ctx) =>
        api.change({ action: choice, expected: state?.revision }, ctx),
      );
      if (result.kind !== "done") throw Error();
      set(result.value);
    } catch {
      set(undefined);
      failed(true);
    } finally {
      lock(false);
    }
  }
  const button = (choice: Choice, en: string, br: string) => (
    <button disabled={busy} onClick={() => void change(choice)}>
      {l(en, br)}
    </button>
  );
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void change("get");
      }}
    >
      <summary>Telegram · {l("All bots", "Todos os bots")}</summary>
      <p>
        {l(
          "Apply to existing and future verified private bots on the same account. Each bot keeps its own preferences, explicit saves and Cron context. No notebook sharing, Dream or paid review.",
          "Vale para bots privados verificados atuais e futuros da mesma conta. Cada bot mantém preferências, pedidos explícitos de memória e contexto de Crons separados. Não compartilha cadernos nem ativa Dream ou revisão paga.",
        )}
      </p>
      <small>
        {l(
          "Existing notebook links take priority and stay independent. Disabling the default keeps stored notes.",
          "Vínculos individuais com cadernos têm prioridade e continuam independentes. Desativar o padrão preserva as notas.",
        )}
      </small>
      {error && (
        <p>
          {l(
            "Unavailable. Refresh to retry.",
            "Indisponível. Atualize para tentar novamente.",
          )}
        </p>
      )}
      {state && (
        <>
          <p>
            {state.enabled
              ? l("Enabled", "Ativado")
              : l("Disabled", "Desativado")}
            {state.suffix && ` · •••${state.suffix}`}
          </p>
          {state.enabled ? (
            button("disable", "Disable default", "Desativar padrão")
          ) : state.paired ? (
            button("enable", "Enable for all bots", "Ativar para todos os bots")
          ) : (
            <p>
              {l(
                "Open a notebook in a paired private session.",
                "Abra um caderno em uma sessão privada vinculada.",
              )}
            </p>
          )}
          {state.matches && (
            <>
              <p>
                {l("This bot", "Este bot")} ·{" "}
                {state.paused
                  ? l("Paused", "Pausado")
                  : l("Inherits", "Herda o padrão")}{" "}
                · {state.count}/100
              </p>
              {state.paused
                ? button("resume", "Resume here", "Retomar aqui")
                : button("pause", "Pause here", "Pausar aqui")}
              {!!state.count &&
                button("clear", "Clear this bot", "Limpar este bot")}
            </>
          )}
          {button(
            "erase",
            "Disable and erase inherited memories",
            "Desativar e apagar memórias herdadas",
          )}
        </>
      )}
      {button("get", "Refresh", "Atualizar")}
    </details>
  );
}
