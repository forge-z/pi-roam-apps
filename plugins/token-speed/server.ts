import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Availability, prefSpeed } from "./plugin.ts";
import { defineFacet } from "@earendil-works/pi-roam/v1";
export default defineFacet((host, facet) => {
  thingServer(host, Availability, { implement: () => ({}) });
  facet.contribute(Preferences, [prefSpeed]);
});
