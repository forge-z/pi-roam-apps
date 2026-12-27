import {
  SessionId,
  Server,
  method,
  obj,
  str,
} from "@earendil-works/pi-roam/v1";
import { usage } from "./plugin.ts";
export const Quotas = usage.remote("session-quotas", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  methods: { read: method(obj({}), str({ max: 2048 })) },
});
