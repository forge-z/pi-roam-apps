import test from "node:test";
import assert from "node:assert/strict";
import { BrowserHost } from "./host.ts";
import { SessionBrowser } from "./session-browser.ts";
import { Tab } from "./tab.ts";
import { BROWSER_SWITCHES } from "./contract.ts";
import { Diagnostics } from "./diagnostics.ts";
import { addressOf } from "./address-text.ts";
import { FILL } from "./form.ts";
import { runInNewContext } from "node:vm";

test("takeover drops in-flight reads and blocks new tools until explicit release", async (t) => {
	const browser = new SessionBrowser({ context: "fixture", send: async () => ({}), guard: {} }, new Set());
	const host = new BrowserHost({ home: ".", pi: () => ({}), executable: () => undefined });
	t.after(() => host.stop());
	host.find = () => browser;
	const op = (fn) => host.agentRequest("fixture", fn);
	assert.ok(!BROWSER_SWITCHES.includes("evaluate"));
	browser.keepPicture("test", "sample");
	await assert.rejects(
		op(async () => {
			browser.control(true);
			return "discarded";
		}),
		/control changed/,
	);
	assert.equal(browser.pictureOf("test"), undefined);
	browser.watchersChanged();
	assert.equal(browser.taken, true);
	await assert.rejects(
		op(async () => assert.fail()),
		/manual control/,
	);
	const tab = {};
	browser.protectedTabs.add(tab);
	assert.throws(() => browser.control(false), /protected/);
	browser.protectedTabs.delete(tab);
	browser.control(false);
	assert.equal(await op(async () => 1), 1);
});
test("diagnostics have fixed labels, no request or exception content", () => {
	const log = new Diagnostics();
	log.error("Uncaught", "sensitive", 2);
	log.response("GET https://example.org/?sensitive", "sensitive", 200);
	assert.doesNotMatch(JSON.stringify(log), /sensitive/);
	assert.equal(addressOf("https://user@example.org"), undefined);
});
test("fill stops on document change before credential delivery", async () => {
	const commands = [];
	const tab = new Tab(
		{ id: "t1", session: "test", target: "target" },
		async (command) => {
			commands.push(command);
			return { frameTree: { frame: { url: "https://example.org/login", loaderId: "changed" } } };
		},
		{},
		() => {},
	);
	assert.equal(await tab.fillLogin("old", "https://example.org/login", "sample", "synthetic-only"), false);
	assert.deepEqual(commands, ["Page.getFrameTree"]);
});
test("fixed login script requires a visible same-origin POST form and exact page; no auto-submit", () => {
	const href = "https://example.org/login";
	class Field {
		set value(v) {
			this.filled = v;
		}
		checkVisibility() {
			return true;
		}
		getClientRects() {
			return [{}];
		}
		dispatchEvent() {}
	}
	const username = new Field(),
		password = new Field();
	username.type = "email";
	password.type = "password";
	const form = {
		method: "post",
		action: "https://other.example/",
		querySelector: () => null,
		querySelectorAll: () => [username, password],
	};
	username.form = password.form = form;
	const window = {};
	window.top = window;
	const invoke = runInNewContext("(" + FILL + ")", {
		URL,
		location: new URL(href),
		document: { querySelectorAll: () => [password] },
		window,
		isSecureContext: true,
		HTMLInputElement: Field,
		Event,
	});
	assert.equal(invoke(href, "example", "synthetic-only"), false);
	form.action = href;
	assert.equal(invoke(href + "2", "example", "synthetic-only"), false);
	assert.equal(username.filled, undefined);
	assert.equal(invoke(href, "example", "synthetic-only"), true);
	assert.equal(password.filled, "synthetic-only");
});
