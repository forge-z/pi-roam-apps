import {
  defineFacet,
  ThingsList,
  Translations,
} from "@earendil-works/pi-roam/v1";
import {
  AutoAwesomeIcon,
  pageHold,
  thingPage,
  useHeld,
  usePageView,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";
import { display, useDisplay } from "./display.tsx";
import {
  accents,
  Availability,
  contrasts,
  labels,
  looks,
  prefAccent,
  prefContrast,
  prefLook,
} from "./plugin.ts";
import css from "./web.module.css";

const palette = { Classic: "", Blue: css.blue, Teal: css.teal, Rose: css.rose };

// One theme per page. Pi owns light/dark mode, the composer and every plugin slot.
function Appearance() {
  const page = usePageView();
  const here =
    page.kind === "app" || page.kind === "target"
      ? page.path.at(-1)
      : undefined;
  const look = useDisplay(prefLook);
  const accent = useDisplay(prefAccent);
  const contrast = useDisplay(prefContrast);
  const requested = here?.present && look === "Clean";
  const access = useHeld(
    ThingsList,
    requested
      ? { workspace: here.workspace, kind: Availability.name, from: "" }
      : undefined,
    ["list"],
  );
  const enabled =
    requested &&
    access.kind === "ready" &&
    access.held.data.list.rows.some(
      (row) => row.available && row.letIn && !row.hidden && !row.blocked,
    );
  useLayoutEffect(() => {
    if (!enabled) return;
    const classes = document.documentElement.classList;
    const styles = [css.clean];
    if (palette[accent]) styles.push(palette[accent]);
    if (contrast === "High") styles.push(css.high);
    classes.add(...styles);
    return () => classes.remove(...styles);
  }, [enabled, accent, contrast]);
  return null;
}

export default defineFacet((_host, self) => {
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: AutoAwesomeIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
  const group = labels.message("group");
  display(self, prefLook, group, labels.message("look"), looks);
  display(self, prefAccent, group, labels.message("accent"), accents);
  display(self, prefContrast, group, labels.message("contrast"), contrasts);
  pageHold(self, Appearance);
});
