// Standalone presentation helper. Keep copies identical (tests/scope-preferences.test.mjs).
// Never use a display preference for authorization or for background work.
import {
  type FacetSelf,
  type MessageData,
  type Preference,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { usePageView, ValueRow } from "@earendil-works/pi-roam/v1/web";
import {
  preferenceView,
  PreferenceChoice,
  usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { useState } from "react";

type Values<T extends string> = {
  base: T;
  overrides: { workspace: WorkspaceId; value: T }[];
};
function usePath() {
  const page = usePageView();
  return page.kind === "app" || page.kind === "target"
    ? page.path.slice(1).filter((row) => row.present)
    : [];
}
export function effective<T extends string>(
  { base, overrides }: Values<T>,
  path: readonly { workspace: WorkspaceId }[],
) {
  for (let i = path.length - 1; i >= 0; i--) {
    const entry = overrides.find((row) => row.workspace === path[i]!.workspace);
    if (entry) return entry.value;
  }
  return base;
}
export function useDisplay<T extends string>(pref: Preference<Values<T>>) {
  const [settings] = usePreference(pref);
  return effective(settings, usePath());
}
export function display<T extends string>(
  self: FacetSelf,
  preference: Preference<Values<T>>,
  group: MessageData,
  title: MessageData,
  labels: Record<T, string>,
) {
  const options = Object.entries<string>(labels).map(([value, label]) => ({
    value,
    label,
  }));
  preferenceView(self, {
    preference,
    group,
    title,
    component: function Picker({ label }) {
      const path = usePath(),
        [open, toggle] = useState(false),
        [settings, set] = usePreference(preference);
      const { base, overrides } = settings;
      return (
        <>
          <ValueRow
            label={label}
            value={labels[effective(settings, path)]}
            onChoose={() => toggle(!open)}
          />
          {open && (
            <>
              <PreferenceChoice
                label="All chats"
                description={undefined}
                options={options}
                value={base}
                onPick={(value, ctx) =>
                  set({ ...settings, base: value as T }, ctx)
                }
              />
              {path.map(({ workspace, name }) => (
                <PreferenceChoice
                  key={workspace}
                  label={name}
                  description="Only here and below"
                  options={[{ value: "", label: "Inherit" }, ...options]}
                  value={
                    overrides.find((x) => x.workspace === workspace)?.value ??
                    ""
                  }
                  onPick={(value, ctx) => {
                    const next = overrides.filter(
                      (x) => x.workspace !== workspace,
                    );
                    if (value) next.push({ workspace, value: value as T });
                    return set({ base, overrides: next }, ctx);
                  }}
                />
              ))}
            </>
          )}
        </>
      );
    },
  });
}
