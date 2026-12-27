import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { prefSpeed } from "./plugin.ts";
import { defineFacet } from "@earendil-works/pi-roam/v1";
export default defineFacet((_host, facet) => {
  facet.contribute(Preferences, [prefSpeed]);
});
