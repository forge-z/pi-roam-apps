import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { Availability, prefAccent, prefContrast, prefLook } from "./plugin.ts";

export default defineFacet((host, self) => {
  thingServer(host, Availability, { implement: () => ({}) });
  self.contribute(Preferences, [prefLook, prefAccent, prefContrast]);
});
