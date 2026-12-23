import {
  admin,
  arr,
  method,
  obj,
  opt,
  Server,
  str,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { loginsPlugin as plugin } from "./plugin.ts";
export const view = plugin.view("logins");
export const labels = plugin.messages({
  en: { name: "Logins", manage: "Manage private logins" },
  "pt-BR": { name: "Logins", manage: "Gerenciar logins privados" },
});
export const Logins = plugin.thing("logins", {
  version: 1,
  seed: { name: "Logins", input: {} },
  input: obj({}),
  ticks: {
    manage: {
      label: labels.message("manage"),
      atLeast: admin,
      for: "people",
      gives: [],
    },
  },
});
export const identity = { id: str({ max: 36 }), revision: str({ max: 36 }) };
export const MAX_EXTRA = 9;
export const metadata = {
  ...identity,
  name: str({ max: 100 }),
  url: str({ max: 2048 }),
  websites: opt(arr(str({ max: 2048 }), { max: MAX_EXTRA })),
};
const item = obj(metadata);
export type Item = Static<typeof item>;
// Only an owner page holds this contract. No secrets in state, events or method results.
export const Account = plugin.remote("account", {
  version: 2,
  hostAddress: () => Server(),
  params: {},
  admission: obj({}),
  methods: {
    list: method(obj({}), arr(item)),
    save: method(
      obj({
        ...metadata,
        username: str({ max: 512 }),
        password: str({ max: 4096 }),
      }),
      str(),
    ),
    remove: method(obj(identity), str()),
  },
});
