import { Server, method, obj, oneOf } from "@earendil-works/pi-roam/v1";
import { backups } from "./plugin.ts";
const status = oneOf("present", "missing", "blocked");
export const Readiness = backups.remote("readiness", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  methods: {
    check: method(
      obj({}),
      obj({ scheduler: status, proactive: status, telegram: status }),
    ),
  },
});
