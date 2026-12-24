import { Server, method, obj, str } from "@earendil-works/pi-roam/v1";
import { usage } from "./plugin.ts";
export const Quotas = usage.remote("quotas", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  methods: { read: method(obj({}), str({ max: 2048 })) },
});
