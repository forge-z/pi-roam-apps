import {
  arr,
  bool,
  int,
  method,
  obj,
  oneOf,
  opt,
  Server,
  SessionId,
  type Static,
  str,
} from "@earendil-works/pi-roam/v1";
import { tracker } from "./plugin.ts";

export const MAX_REPOS = 8;
export const MAX_ITEMS = 20;
export const MAX_NAME = 140;
export const MAX_TITLE = 140;

// Only a single pair of safe ASCII path components. Reject pasted links and credentials.
export function repository(input = "") {
  if (
    input.length > MAX_NAME ||
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9_.-]{1,100}$/.test(
      input,
    )
  )
    return;
  const [owner, repo] = input.split("/");
  if (
    owner.includes("--") ||
    repo === "." ||
    repo === ".." ||
    /\.git$/i.test(repo) ||
    /^(github_pat_|gh[opusr]_)/i.test(repo)
  )
    return;
  return input.toLowerCase();
}

const name = str({ max: MAX_NAME });
export const request = obj({
  action: oneOf("list", "add", "remove", "clear", "refresh"),
  name: opt(name),
});
const item = obj({
  number: int({ min: 1 }),
  kind: oneOf("PR", "Issue"),
  draft: bool(),
  title: str({ max: 2 * MAX_TITLE + 1 }),
  updated: int(),
});
const report = obj({
  name,
  checked: int(),
  more: bool(),
  items: arr(item, { max: MAX_ITEMS }),
});
export const saved = obj({
  names: arr(name, { max: MAX_REPOS }),
  message: str(),
});
const response = obj({
  names: arr(name, { max: MAX_REPOS }),
  message: str(),
  report: opt(report),
});
export type Request = Static<typeof request>;
export type Item = Static<typeof item>;
export type Report = Static<typeof report>;
export type Response = Static<typeof response>;

export const Tracker = tracker.remote("tracker", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { run: method(request, response) },
});
