import { Server, evolve, method, obj, oneOf } from "@earendil-works/pi-roam/v1";
import { backups } from "./plugin.ts";
const status = oneOf("present", "missing", "blocked");
const primary = { scheduler: status, proactive: status, telegram: status };
export const ReadinessV1 = backups.remote("readiness", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  methods: {
    check: method(obj({}), obj(primary)),
  },
});
export const Readiness = evolve(ReadinessV1, (e) =>
  e.result("check", obj({ ...primary, skills: status })),
);
