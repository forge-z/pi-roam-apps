import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { setImmediate as tick } from "node:timers/promises";
import test from "node:test";
import { Pane } from "./pane.ts";
import { SessionBrowser } from "./session-browser.ts";
function fixture(t, act = true, notify = async () => {}) {
	const socket = Object.assign(new EventEmitter(), { OPEN: 1, readyState: 1, send: () => {} });
	const browser = new SessionBrowser({ context: "fixture", send: async () => ({}), guard: {} }, new Set());
	const host = { find: () => browser, state: () => browser.state(), watch: () => () => {} };
	new Pane(socket, host, "test", act, notify);
	t.after(() => socket.emit("close"));
	t.after(() => browser.end());
	return {
		browser,
		socket,
		send: async (take) => {
			socket.emit("message", Buffer.from(JSON.stringify({ type: "control", take })), false);
			await tick();
		},
	};
}
test("only an explicit successful handback notifies; duplicate clicks, failed releases and timers stay silent", async (t) => {
	const events = [];
	const { browser, send } = fixture(t, true, async (current) => events.push(current));
	await send(false);
	await send(true);
	await send(true);
	browser.protectedTabs.add({});
	await send(false);
	assert.ok(browser.taken);
	browser.protectedTabs.clear();
	browser.filling = true;
	await send(false);
	browser.filling = false;
	assert.equal(events.length, 0);
	await send(false);
	await send(false);
	assert.equal(events.length, 1);
	assert.ok(events[0]());
	await send(true);
	assert.ok(!events[0]());
	browser.control(false);
	assert.equal(events.length, 1);
});
test("viewer cannot trigger an agent turn", async (t) => {
	let count = 0;
	const { browser, send } = fixture(t, false, async () => {
		count++;
	});
	browser.control(true);
	await send(false);
	assert.ok(browser.taken);
	assert.equal(count, 0);
});
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { testServer, testModelProvider, ids, TEST_MODEL_PROVIDER, owner } from "@earendil-works/pi-roam/v1/testing";
import { Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { notifyHandback } from "./handback.ts";
test("private session receives a plugin input, never a person message", { timeout: 120_000 }, async (t) => {
	const server = await testServer(
		{ plugins: [fileURLToPath(new URL("./", import.meta.url)), TEST_MODEL_PROVIDER] },
		ctx,
	);
	t.after(() => server.close(ctx));
	const admin = await owner(server, ctx);
	const workspace = await server.host.root(async (root) => (await root.get(Things, {})).pi({}, root), ctx);
	const provider = await testModelProvider(server, { workspace, by: admin, script: ["Control received."] }, ctx);
	const { workspace: session } = await server.host.root(
		async (root) =>
			makeWorkspace(
				await root.get(Things, {}),
				SessionWorkspace,
				{
					workspace,
					name: "Test",
					input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
					by: { kind: "person", person: admin.person },
				},
				root,
			),
		ctx,
	);
	await notifyHandback(server.host, session, admin, ctx, () => false);
	await notifyHandback(server.host, session, admin, ctx, () => true);
	const answer = () =>
		server.host.root(async (root) => (await root.get(SessionControl, { session })).answer({ entries: 20 }, root), ctx);
	let result;
	// The isolated worker may cold-start well after delivery on a loaded machine.
	const deadline = performance.now() + 45_000;
	while (performance.now() < deadline) {
		result = (await answer()).answers.at(-1);
		if (result?.text === "Control received.") break;
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	assert.equal(result?.text, "Control received.");
	assert.equal(result.author.kind, "plugin");
	assert.equal(result.author.plugin, "forge.browser");
});

test("a pending attachment is discarded even if another pane already returned control", async (t) => {
	const { browser, socket } = fixture(t);
	const picks = [];
	socket.send = (text) => {
		const message = JSON.parse(text);
		if (message.type === "picked") picks.push(message.pick);
	};
	const pending = Promise.withResolvers();
	browser.show({ url: "https://example.org/", picture: () => pending.promise });
	const shot = async () => {
		socket.emit("message", Buffer.from(JSON.stringify({ type: "shot" })), false);
		await tick();
	};
	await shot();
	browser.control(true);
	browser.control(false);
	pending.resolve("synthetic");
	await tick();
	assert.equal(picks.length, 0);
	await shot();
	assert.equal(picks.length, 1);
	assert.equal(browser.pictureOf(picks[0].pick), "synthetic");
});

test("closing a pane during protected handback leaves control with the person", async (t) => {
	const check = Promise.withResolvers();
	let notices = 0;
	const { browser, socket, send } = fixture(t, true, async () => notices++);
	await send(true);
	const tab = { prepareHandback: () => check.promise };
	browser.show(tab);
	browser.protectedTabs.add(tab);
	await send(false);
	assert.ok(browser.filling);
	socket.emit("close");
	check.resolve(true);
	await tick();
	assert.ok(browser.taken && !browser.filling && browser.protectedTabs.has(tab));
	assert.equal(notices, 0);
});

test("a queued release cannot undo another pane's new takeover", async (t) => {
	const { browser, socket, send } = fixture(t);
	await send(true);
	socket.emit("message", Buffer.from(JSON.stringify({ type: "control", take: false })), false);
	browser.control(false);
	browser.control(true);
	await tick();
	assert.ok(browser.taken);
});

test("slow preflight, cancellation and ambiguous delivery: check again, never replay", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	t.mock.method(AbortSignal, "timeout", (ms) => {
		const controller = new AbortController();
		setTimeout(() => controller.abort(), ms);
		return controller.signal;
	});
	let elapsed = 12_000, attempts = 0, current = true, cancel = false;
	let ticks = ["send"];
	const principal = { kind: "person" };
	const host = {
		root: async (fn, bounded, options) => {
			if (options) {
				assert.equal(options.principal, principal);
				t.mock.timers.tick(elapsed);
				if (cancel) current = false;
				return { ticks };
			}
			const send = async (input) => {
				attempts++;
				assert.equal(input.whenBusy, "followUp");
				assert.equal(input.text, "Browser control returned.");
				if (attempts > 1) throw Error("lost acknowledgement");
			};
			return fn({ get: async () => ({ send }) });
		},
	};
	const run = () => notifyHandback(host, "fixture", principal, ctx, () => current);
	await run();
	assert.equal(attempts, 1);
	await assert.rejects(run(), /lost acknowledgement/);
	assert.equal(attempts, 2);
	cancel = true;
	await run();
	cancel = false;
	current = true;
	ticks = ["read"];
	await assert.rejects(run(), /permission/);
	ticks = ["send"];
	elapsed = 31_000;
	await assert.rejects(run(), /abort/i);
	assert.equal(attempts, 2);
});
