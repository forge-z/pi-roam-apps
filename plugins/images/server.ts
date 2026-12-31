import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Availability } from "./plugin.ts";

// Only the native access marker lives on Pi. No file API or image store.
export default defineFacet((host) => {
  thingServer(host, Availability, { implement: () => ({}) });
});
