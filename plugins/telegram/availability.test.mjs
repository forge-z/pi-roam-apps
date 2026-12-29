import test from "node:test";
import assert from "node:assert/strict";
import { bindInbox, inboxBus } from "./inbox.ts";
import { panel } from "./menu.ts";

function fixture(t) {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const bots = new Map(),
    states = [],
    calls = [],
    reviews = [];
  const unexpected = () => calls.push("unexpected");
  const inbox = {
    available: async (session) => {
      calls.push(session);
      return bots.get(session).allowed;
    },
    review: async ({ session }) => {
      reviews.push(session);
      return { text: "Review", active: true, token: "secret" };
    },
    watchState: ({ session }, main) => {
      states.push([session, main]);
      return bots.get(session).watch;
    },
    due: () => false,
    message: unexpected,
    change: unexpected,
    dispatchCheck: unexpected,
  };
  const offer = ({ offers }) => offers.push(inbox);
  inboxBus.subscribe(offer);
  t.after(() => {
    inboxBus.unsubscribe(offer);
    for (const b of bots.values()) b.live = false;
  });
  function pair(name, config = {}) {
    const session = `session-${name}`;
    const c = {
      session,
      user: "123456789",
      person: "owner",
      token: "fixture:secret",
      ...config,
    };
    const b = {
      live: true,
      allowed: true,
      main: `main-${name}`,
      watch: { state: "active", bot: name },
    };
    bots.set(session, b);
    const pi = {
      main: async () => b.main,
      privateMain: async () => {
        b.onAccess?.();
        if (b.shared) throw Error("secret");
        return b.main;
      },
      taskState: unexpected,
      inspect: unexpected,
      launch: unexpected,
    };
    const api = {
      send: unexpected,
      controls: async (text, rows) => {
        b.card = { text, buttons: rows.flat() };
        return 10;
      },
    };
    b.tick = bindInbox(c, `target-${name}`, pi, api, unexpected, () => b.live);
    b.press = (label) => {
      const button = b.card.buttons.find((x) => x.text === label);
      assert.ok(button, label);
      return panel(c, pi, api, {}, button.callback_data, Date.now(), 10);
    };
    b.open = async () => {
      await panel(c, pi, api, {}, "tools", Date.now());
      await b.press("Bot Inbox");
    };
    return b;
  }
  return { pair, calls, reviews, states };
}

test("private availability reports scheduled ticks, never reads or probes other mailboxes", async (t) => {
  const { pair, calls, reviews, states } = fixture(t);
  const here = pair("local"),
    peer = pair("peer_2");
  pair("off").watch.state = "off";
  pair("paused").watch.state = "paused";
  pair("bad").watch.bot = "invalid_slug\nsecret";
  pair("foreign", { person: "other" });
  pair("different", { user: "222" });
  pair("disabled", { disabled: true });
  pair("stopped").live = false;
  pair("excluded").allowed = false;
  pair("shared").shared = true;
  await here.tick();
  await peer.tick(true);
  await here.open();
  await here.press("Availability");
  assert.match(here.card.text, /This bot · local — Watch enabled · idle/);
  assert.match(here.card.text, /Other bot · peer_2 — Watch enabled · busy/);
  assert.match(here.card.text, /Other bot — Watch disabled/);
  assert.match(here.card.text, /Other bot — Watch paused/);
  assert.match(
    here.card.text,
    /Other bot · identity unconfirmed — Watch enabled · no tick yet/,
  );
  assert.doesNotMatch(
    JSON.stringify(here.card),
    /session-|main-|target-|owner|123456789|secret|invalid_slug/,
  );
  assert.deepEqual(
    states,
    ["local", "peer_2", "off", "paused", "bad"].map((name) => [
      `session-${name}`,
      `main-${name}`,
    ]),
  );
  t.mock.timers.tick(60001);
  await peer.tick(false);
  await here.press("Refresh");
  assert.match(here.card.text, /local — Watch enabled · stale tick/);
  assert.match(here.card.text, /peer_2 — Watch enabled · idle/);
  assert.deepEqual(reviews, ["session-local"]);
  assert.doesNotMatch(
    calls.join(),
    /foreign|different|disabled|stopped|unexpected/,
  );
});

test("private availability rechecks requester and peers before disclosure", async (t) => {
  const { pair, states } = fixture(t);
  const here = pair("here"),
    peer = pair("peer");
  await here.open();
  peer.onAccess = () => {
    peer.allowed = false;
  };
  await here.press("Availability");
  assert.doesNotMatch(here.card.text, /Other bot/);
  assert.deepEqual(states.splice(0), [["session-here", "main-here"]]);
  peer.allowed = true;
  peer.onAccess = () => {
    here.allowed = false;
  };
  await here.press("Refresh");
  assert.doesNotMatch(here.card.text, /Watch enabled/);
  assert.deepEqual(states, []);
  here.allowed = true;
  await here.open();
  here.main = "changed";
  await here.press("Availability");
  assert.deepEqual(states, []);
});
