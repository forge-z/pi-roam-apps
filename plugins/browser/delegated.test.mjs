import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { SIGN_IN } from "./form.ts";
import { Tab } from "./tab.ts";
const url = "https://example.org/login";
function page() {
	const calls = [];
	const attributes = { action: "/session", method: "post" };
	const form = {
		hasAttribute: () => false,
		getAttribute: (key) => attributes[key],
		querySelector: () => null,
		querySelectorAll: () => inputs,
	};
	const inputs = ["email", "password", "hidden"].map((type) => ({
		type,
		form,
		name: type,
		value: type === "hidden" ? "csrf" : "",
		checkVisibility: () => true,
		getClientRects: () => [{}],
	}));
	const window = {};
	window.top = window;
	const document = { baseURI: url, querySelector: () => null, querySelectorAll: () => [inputs[1]] };
	const invoke = runInNewContext("(" + SIGN_IN + ")", {
		window,
		isSecureContext: true,
		location: new URL(url),
		document,
		URL,
		URLSearchParams,
		AbortSignal,
		fetch: async (target, options) => {
			calls.push({ target, options });
			return { type: "opaqueredirect" };
		},
	});
	return { invoke, inputs, attributes, calls, document };
}
test("only the approved same-origin POST is sent, with no DOM fill, response echo or redirect replay", async () => {
	const { invoke, inputs, calls } = page();
	const shape = await invoke(url);
	assert.equal(typeof shape, "string");
	assert.equal(calls.length, 0);
	assert.equal(await invoke(url, shape, "fixture-user", "fixture-password"), true);
	assert.equal(calls.length, 1);
	const [{ target, options }] = calls;
	assert.equal(target, "https://example.org/session");
	assert.equal(options.redirect, "manual");
	assert.equal(options.mode, "same-origin");
	assert.equal(options.method, "POST");
	assert.equal(options.body.get("password"), "fixture-password");
	assert.equal(options.body.get("hidden"), "csrf");
	assert.equal(inputs[0].value + inputs[1].value, "");
});
test("mismatched target, method, fields, duplicate inputs and challenges stop before sending", async () => {
	for (const change of [
		(p) => (p.attributes.action = "https://other.example/"),
		(p) => (p.attributes.action = "/another"),
		(p) => (p.attributes.method = "get"),
		(p) => (p.inputs[0].name = "other"),
		(p) => p.inputs.push(p.inputs[0]),
		(p) => (p.document.querySelector = () => ({})),
	]) {
		const p = page();
		const shape = await p.invoke(url);
		change(p);
		assert.equal(await p.invoke(url, shape, "test", "secret"), false);
		assert.equal(p.calls.length, 0);
	}
});
test("late revocation prevents delivery to renderer and restores service-worker policy", async () => {
	const sent = [];
	const tab = new Tab(
		{ id: "t1", session: "fixture", target: "t" },
		async (method, params) => {
			sent.push([method, params]);
			return { frameTree: { frame: { id: "f", loaderId: "l", url } }, executionContextId: 1 };
		},
		{},
		() => {},
	);
	assert.equal(
		await tab.signIn("l", url, {
			shape: "fixture",
			user: "sample",
			password: "synthetic-only",
			valid: async () => false,
		}),
		false,
	);
	assert.doesNotMatch(JSON.stringify(sent), /synthetic-only|Runtime.callFunctionOn/);
	assert.deepEqual(sent.at(-1), ["Network.setBypassServiceWorker", { bypass: false }]);
});

test("only a private free tab can submit; takeover invalidates the pending request; no account data in receipt", async (t) => {
	const { channel } = await import("node:diagnostics_channel");
	const { submitApproved } = await import("./login.ts");
	const bus = channel("forge.logins.browser.v1");
	let visited;
	let take = false,
		posts = 0,
		lookups = 0;
	const tab = {
		url,
		id: "t1",
		documentId: async () => "current",
		signIn: async (_loader, _url, auth) => {
			if (take) browser.generation++;
			if (!(await auth.valid())) return false;
			posts++;
			auth.landed("https://example.org/dashboard");
			return true;
		},
		go: async (target) => {
			visited = target;
		},
		settle: async () => {},
	};
	const browser = { active: tab, generation: 0, state: () => ({ control: "free" }) };
	const host = { find: () => browser, logins: true };
	const ctx = { principal: { kind: "worker", session: "test" } };
	const offer = (items) =>
		items.push({
			submit: async (_ctx, _origin, _url, callback) => {
				lookups++;
				return callback("synthetic-form", "synthetic-user", "synthetic-password", async () => true);
			},
		});
	bus.subscribe(offer);
	t.after(() => bus.unsubscribe(offer));
	const signin = (origin = "https://example.org") => submitApproved(host, "test", origin, ctx, async () => {});
	assert.ok((await signin("https://unrelated.example")).problem);
	assert.equal(lookups, 0);
	take = true;
	assert.ok((await signin()).problem);
	assert.equal(posts, 0);
	take = false;
	const result = await signin();
	assert.equal(posts, 1);
	assert.doesNotMatch(JSON.stringify(result), /synthetic/);
	assert.equal(result.tab, tab.id);
	assert.equal(visited, "https://example.org/dashboard");
});
import { LoginRedirect } from "./login-redirect.ts";
test("only a correlated simple same-origin GET redirect can be used", () => {
	const action = "https://example.org/session",
		target = "https://example.org/dashboard";
	function resolve(destination, status = 302, extra = {}, duplicate = false) {
		const tracker = new LoginRedirect("current", action);
		const event = { type: "Fetch", requestId: "first", loaderId: "current", request: { url: action, method: "POST" } };
		tracker.observe(event);
		if (duplicate) tracker.observe({ ...event, requestId: "second" });
		tracker.observe({
			...event,
			request: { url: destination, method: "GET" },
			redirectResponse: { status, url: action },
			...extra,
		});
		return tracker.destination("sample", "synthetic");
	}
	for (const status of [301, 302, 303]) assert.equal(resolve(target, status), target);
	for (const status of [307, 308, 200, 400]) assert.equal(resolve(target, status), undefined);
	for (const url of [
		"https://other.example/",
		"http://example.org/",
		"https://test@example.org/",
		target + "?query",
		target + "#fragment",
		target + "/synthetic",
		target + "/%73ample",
		action,
	])
		assert.equal(resolve(url), undefined);
	for (const extra of [
		{ requestId: "other" },
		{ loaderId: "other" },
		{ type: "Document" },
		{ request: { url: target, method: "POST" } },
	])
		assert.equal(resolve(target, 302, extra), undefined);
	assert.equal(resolve(target, 302, {}, true), undefined);
});
