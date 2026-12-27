// Personal choices only. Each plugin ships its own picker, never an access check.
import type {
  FacetSelf,
  MessageData,
  Preference,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { usePageView, ValueRow } from "@earendil-works/pi-roam/v1/web";
import {
  preferenceView,
  PreferenceChoice,
  usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { useState } from "react";

type Choice<T extends string> = Preference<{
  base: T;
  overrides: { workspace: WorkspaceId; value: T }[];
}>;
function useScope<T extends string>(preference: Choice<T>) {
  const page = usePageView();
  const path =
    page.kind === "app" || page.kind === "target"
      ? page.path.slice(1).filter((row) => row.present)
      : [];
  const [{ base, overrides }, set] = usePreference(preference);
  const local = (id: WorkspaceId) =>
    overrides.find((r) => r.workspace === id)?.value;
  const value = path.reduce((v, row) => local(row.workspace) ?? v, base);
  return { value, path, local, base, overrides, set };
}
export function useDisplay<T extends string>(pref: Choice<T>) {
  return useScope(pref).value;
}
export function display<T extends string>(
  self: FacetSelf,
  preference: Choice<T>,
  group: MessageData,
  title: MessageData,
  choices: readonly T[],
  format: (value: T) => string = String,
) {
  const options = choices.map((value) => ({ value, label: format(value) }));
  const scoped = [{ value: "" as const, label: "Inherit" }, ...options];
  preferenceView(self, {
    preference,
    group,
    title,
    component: function Picker({ label }) {
      const [open, toggle] = useState(false);
      const { value, path, local, base, overrides, set } = useScope(preference);
      const all = { workspace: undefined, name: "All chats" };
      return (
        <>
          <ValueRow
            label={label}
            value={format(value)}
            onChoose={() => toggle(!open)}
          />
          {open &&
            [all, ...path].map(({ workspace, name }) => (
              <PreferenceChoice<T | "">
                key={workspace ?? "all"}
                label={name}
                description={workspace ? "Only here and below" : undefined}
                options={workspace ? scoped : options}
                value={workspace ? (local(workspace) ?? "") : base}
                onPick={(pick, ctx) => {
                  if (!workspace)
                    return set({ base: pick || base, overrides }, ctx);
                  const next = overrides.filter(
                    (r) => r.workspace !== workspace,
                  );
                  if (pick) next.push({ workspace, value: pick });
                  return set({ base, overrides: next }, ctx);
                }}
              />
            ))}
        </>
      );
    },
  });
}
