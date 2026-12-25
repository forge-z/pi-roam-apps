import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate as tick } from "node:timers/promises";
import { followAccess } from "./access.ts";
import { Chrome } from "./chrome.ts";
import { Guard } from "./guard.ts";
import { BrowserHost } from "./host.ts";
import { MAX_TABS } from "./limits.ts";
import { SessionBrowser } from "./session-browser.ts";

function fixture(t) {
	const creates = [], closed = [], shown = [];
	const send = async (method, args, session) => {
		if (method === "Target.createTarget") {
			const request = Promise.withResolvers();
			creates.push(request);
			return request.promise;
		}
		if (method === "Target.closeTarget") closed.push(args.targetId);
		if (method === "Page.bringToFront") shown.push(session);
		return {};
	};
	const browser = new SessionBrowser({ context: "fixture", send, guard: {} }, new Set());
	t.after(() => browser.end());
	return { browser, creates, closed, shown };
}

test("reverse create replies claim their own targets, not interleaved popups", async (t) => {
	const { browser, creates, shown } = fixture(t);
	const first = browser.open(), second = browser.open();
	browser.attached("b", "B");
	browser.attached("popup", "P", true);
	browser.attached("no-opener", "N");
	browser.attached("a", "A");
	await tick();
	assert.deepEqual(shown, ["popup"]);
	creates[1].resolve({ targetId: "B" });
	assert.equal((await second).session, "b");
	creates[0].resolve({ targetId: "A" });
	assert.equal((await first).session, "a");
	assert.deepEqual(shown.sort(), ["a", "b", "no-opener", "popup"]);
});

test("popups cannot exceed the cap or consume a known reservation", async (t) => {
	const { browser, creates, closed } = fixture(t);
	for (let i = 0; i < MAX_TABS - 1; i++) browser.attached(`session${i}`, `target${i}`);
	const opening = browser.open();
	browser.attached("popup", "P", true);
	browser.attached("new", "N");
	browser.attached("other", "O");
	creates[0].resolve({ targetId: "N" });
	assert.equal((await opening).session, "new");
	assert.deepEqual(closed, ["P", "O"]);
	assert.equal(browser.tabs.size, MAX_TABS);
});

test("takeover wins against pending agent startup and an unmatched popup", async (t) => {
	const { browser, creates, shown } = fixture(t);
	const opening = browser.agentActs((free) => browser.open(free));
	await tick();
	browser.attached("agent", "A");
	browser.attached("popup", "P");
	browser.control(true);
	creates[0].resolve({ targetId: "A" });
	await assert.rejects(opening, /person/);
	await tick();
	assert.deepEqual(shown, []);
});

test("idle teardown checks again after queueing; unwatch and active work are respected", async (t) => {
	t.mock.timers.enable({ apis: ["setInterval"] });
	t.mock.method(Guard, "start", async () => ({ stop: async () => {} }));
	t.mock.method(Chrome, "start", async () => ({
		pipe: { send: async () => ({ browserContextId: "fixture" }) }, stop: async () => {},
	}));
	const home = await mkdtemp(join(tmpdir(), "browser-idle-"));
	t.after(() => rm(home, { recursive: true, force: true }));
	const host = new BrowserHost({ home, executable: () => process.execPath, idleMs: 100, sweepMs: 10 });
	t.after(() => host.stop());
	const browser = await host.open("fixture");
	browser.usedAt = 0;
	t.mock.timers.tick(10);
	const unwatch = host.watch("fixture", { visible: true, state: assert.fail });
	await tick();
	assert.equal(host.find("fixture"), browser);
	unwatch();
	browser.usedAt = 0;
	unwatch();
	t.mock.timers.tick(10);
	browser.personActs();
	await tick();
	assert.equal(host.find("fixture"), browser);
	browser.usedAt = 0;
	await host.agentRequest("fixture", async () => {
		t.mock.timers.tick(10);
		await tick();
		assert.equal(host.find("fixture"), browser);
	});
	t.mock.timers.tick(10);
	await tick();
	assert.equal(host.find("fixture"), undefined);
});

test("stopped access observers release once and ignore late events", async () => {
	let callback, stops = 0, releases = 0;
	const closed = Promise.withResolvers();
	const watch = {
		value: { rows: [{ machine: "test", access: "use" }] },
		start: (fn) => { callback = fn; },
		stop: () => stops++, closed: closed.promise,
	};
	const follow = () => followAccess("fixture", {
		get: async () => ({
			thing: { value: "test" }, machines: { watch: async () => watch }, release: () => releases++,
		}),
	});
	const followed = await follow();
	followed.onChange(assert.fail);
	followed.stop();
	followed.stop();
	await callback({ kind: "failed" });
	assert.equal(stops, 1);
	assert.equal(releases, 1);
	const again = await follow();
	const events = [];
	again.onChange((access) => events.push(access));
	await callback({ kind: "failed" });
	closed.resolve({ kind: "failed" });
	await tick();
	assert.deepEqual(events, ["unknown"]);
	again.stop();
});
