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
import { Availability, labels, looks, prefLook } from "./plugin.ts";
import css from "./web.module.css";

// One marker per page. Pi owns light/dark mode, the composer and every plugin slot.
function Appearance() {
  const page = usePageView();
  const here =
    page.kind === "app" || page.kind === "target"
      ? page.path.at(-1)
      : undefined;
  const look = useDisplay(prefLook);
  const access = useHeld(
    ThingsList,
    here?.present && look === "Clean"
      ? { workspace: here.workspace, kind: Availability.name, from: "" }
      : undefined,
    ["list"],
  );
  const enabled =
    here?.present &&
    look === "Clean" &&
    access.kind === "ready" &&
    access.held.data.list.rows.some(
      (row) => row.available && row.letIn && !row.hidden && !row.blocked,
    );
  useLayoutEffect(() => {
    if (!enabled) return;
    const classes = document.documentElement.classList;
    classes.add(css.clean);
    return () => classes.remove(css.clean);
  }, [enabled]);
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
  display(
    self,
    prefLook,
    labels.message("group"),
    labels.message("look"),
    looks,
  );
  pageHold(self, Appearance);
});
