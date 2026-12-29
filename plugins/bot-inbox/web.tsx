import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { MonitoringIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { Availability, labels } from "./plugin.ts";
export default defineFacet((_, self) => {
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("title"),
    icon: MonitoringIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("hidden"),
  });
});
