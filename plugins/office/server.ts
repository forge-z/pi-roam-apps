import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { office, Tools, names } from "./contract.ts";
const switches = office.thingValue(Tools, "switches", switchesValue(names));
export default defineFacet((host) =>
  serveToolSwitches(host, Tools, names, switches),
);
