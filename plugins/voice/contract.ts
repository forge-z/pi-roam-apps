import {
  arr,
  method,
  obj,
  oneOf,
  opt,
  Server,
  SessionId,
  str,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { voice } from "./plugin.ts";
export const Cabinet = voice.thing("keys", {
  version: 1,
  seed: { name: "Voice keys", input: {} },
  input: obj({}),
  ticks: {},
});
const command = obj({
  provider: oneOf("OpenAI", "Mistral"),
  action: oneOf(
    "get",
    "connect",
    "refresh",
    "remove",
    "start",
    "audio",
    "finish",
    "cancel",
    "send",
    "answer",
    "render",
  ),
  key: opt(str({ max: 512 })),
  model: opt(str({ max: 100 })),
  binding: opt(str({ max: 64 })),
  id: opt(str({ max: 40 })),
  data: opt(str({ max: 32768 })),
  revision: opt(str({ max: 40 })),
});
const state = obj({
  revision: str(),
  models: arr(str()),
  message: str(),
  binding: opt(str({ max: 64 })),
  id: opt(str()),
  text: opt(str()),
  clip: opt(str({ max: 960000 })),
  phase: opt(oneOf("draft", "listening", "waiting", "reply")),
});
export type Command = Static<typeof command>;
export type State = Static<typeof state>;
export const Review = voice.remote("voice", {
  version: 2,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { change: method(command, state) },
});
