import {
  editor,
  method,
  obj,
  str,
  bool,
  opt,
  type IdOf,
} from "@earendil-works/pi-roam/v1";
import { exa } from "./plugin.ts";
export const view = exa.view("explore");
export const labels = exa.messages({
  en: {
    name: "Exa",
    view: "Research",
    use: "Use the connected Exa account",
    configure: "Connect an Exa account",
  },
  "pt-BR": {
    name: "Exa",
    view: "Pesquisa",
    use: "Usar a conta Exa",
    configure: "Conectar uma conta Exa",
  },
});
export const input = obj({
  operation: str({ min: 1, max: 80 }),
  json: opt(str({ max: 150000 })),
  confirm: opt(bool()),
});
export const result = obj({ status: str(), json: str() });
export const Panel = exa.thing("panel", {
  version: 1,
  make: { atLeast: editor },
  input: obj({}),
  state: { connected: bool() },
  methods: {
    call: method(input, result),
    connect: method(obj({ key: str({ max: 512 }) }), str()),
  },
  ticks: {
    use: {
      label: labels.message("use"),
      atLeast: editor,
      gives: ["connected", "call"],
    },
    configure: {
      label: labels.message("configure"),
      atLeast: editor,
      gives: ["connect"],
    },
  },
});
export const panel = str<IdOf<typeof Panel>>();
import { Server, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
// Navigation only. The destination still enforces its normal permissions.
export const Destination = exa.remote("destination", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: {
    resolve: method(
      obj({}),
      obj({ target: opt(obj({ workspace: WorkspaceId, thing: panel })) }),
    ),
  },
});
export const Research = exa.remote("research", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  state: { configured: bool() },
  methods: { call: method(input, result) },
});
