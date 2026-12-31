import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Availability } from "./plugin.ts";

export default defineFacet((host) => {
  thingServer(host, Availability, { implement: () => ({}) });
});
