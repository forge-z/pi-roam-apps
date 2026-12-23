// Optional sandboxed integration test. Every request is fulfilled locally with synthetic data.
import assert from "node:assert/strict";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { chromium } from "playwright-core";
import { findChrome } from "./chrome.ts";
import { Tab } from "./tab.ts";
import { SessionBrowser } from "./session-browser.ts";
import { libraryEnv } from "./libraries.ts";
const executablePath = await findChrome(undefined, homedir());
assert.ok(executablePath, "Chromium is required");
const home = await mkdtemp(join(tmpdir(), "browser-sign-in-"));
let engine;
try {
	engine = await chromium.launch({
		executablePath,
		chromiumSandbox: true,
		env: { HOME: home, PATH: "/usr/bin:/bin", ...(await libraryEnv(executablePath, home)) },
		args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
	});
	const page = await engine.newPage({ serviceWorkers: "block" });
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Page.enable");
	await cdp.send("Network.enable");
	const url = "https://login.example/form",
		destination = "https://login.example/dashboard";
	const {
		frameTree: { frame },
	} = await cdp.send("Page.getFrameTree");
	const send = (method, args) => cdp.send(method, args);
	const tab = new Tab(
		{ id: "t1", session: "fixture", target: frame.id },
		send,
		{ refused: () => false, check: async () => ({ ok: true }) },
		() => {},
	);
	for (const event of [
		"Network.requestWillBeSent",
		"Page.frameNavigated",
		"Page.frameStartedLoading",
		"Page.frameStoppedLoading",
		"Page.navigatedWithinDocument",
	])
		cdp.on(event, (data) => tab.received(event, data, "fixture"));
	let calls = 0,
		unexpected = false,
		correct = false,
		redirect = 307;
	await page.route("**/*", async (route) => {
		const req = route.request();
		if (req.url() === url && req.method() === "GET")
			return route.fulfill({
				contentType: "text/html",
				body: `<form action="/session" method="post"><input name="email" type="text"><input name="secret" type="password"><button>Enter</button></form><script>window.fetch=()=>{throw new Error('page fetch should not run')}</script>`,
			});
		if (req.url() === "https://login.example/session" && req.method() === "POST") {
			calls++;
			correct = req.postData() === "email=synthetic&secret=fixture";
			if (req.isNavigationRequest())
				return route.fulfill({
					status: 200,
					contentType: "text/html",
					headers: { "set-cookie": "testSession=synthetic; HttpOnly; Secure; Path=/" },
					body: `<script>location.replace("/dashboard")</script>`,
				});
			return route.fulfill({
				status: redirect,
				headers: {
					location: redirect === 307 ? "https://other.example/redirect" : "/dashboard",
					"set-cookie": "testSession=synthetic; HttpOnly; Secure; Path=/",
				},
			});
		}
		if (
			req.url() === destination &&
			req.method() === "GET" &&
			(await req.headerValue("cookie"))?.includes("testSession=synthetic")
		)
			return route.fulfill({ contentType: "text/html", body: "<h1>Signed in</h1>" });
		unexpected = true;
		return route.abort();
	});
	await page.goto(url);
	const loader = await tab.documentId();
	const shape = await tab.signIn(loader, url);
	assert.equal(typeof shape, "string");
	let landing;
	const auth = {
		shape,
		user: "synthetic",
		password: "fixture",
		valid: async () => true,
		landed: (url) => {
			landing = url;
		},
	};
	assert.equal(await tab.signIn(loader, url, auth), true);
	assert.equal(landing, undefined);
	assert.equal(calls, 1);
	assert.equal(correct, true);
	assert.equal(unexpected, false);
	assert.equal(await page.locator("input").evaluateAll((nodes) => nodes.every((node) => !node.value)), true);
	await page.context().clearCookies();
	redirect = 302;
	assert.equal(await tab.signIn(loader, url, auth), true);
	assert.equal(landing, destination);
	await tab.go(landing);
	await tab.settle();
	assert.equal(page.url(), destination);
	assert.equal(await page.textContent("body"), "Signed in");
	assert.equal(calls, 2);
	assert.equal(unexpected, false);
	await page.context().clearCookies();
	await page.goto(url);
	const browser = new SessionBrowser({ context: "fixture", send, guard: {} }, new Set());
	browser.tabs.set(tab.id, tab);
	browser.show(tab);
	browser.control(true);
	assert.equal(
		await tab.fillLogin(await tab.documentId(), url, auth.user, auth.password, () => browser.protectedTabs.add(tab)),
		true,
	);
	await assert.rejects(browser.giveBack(), /protected/);
	assert.equal(browser.taken, true);
	await page.locator("button").click();
	await page.waitForURL(destination, { timeout: 3000 });
	await tab.settle();
	assert.equal(page.url(), destination);
	assert.equal(await browser.giveBack(), true);
	assert.equal(browser.taken, false);
	assert.equal(browser.active, tab);
	assert.equal(await page.goBack(), null);
	assert.equal(page.url(), destination);
	assert.equal(await page.textContent("body"), "Signed in");
	assert.equal(calls, 3);
	assert.equal(unexpected, false);
	console.log(
		"Sandboxed fixture: blocked 307 replay, followed 302 via GET, kept the signed-in tab and removed form history.",
	);
} finally {
	await engine?.close();
	await rm(home, { recursive: true, force: true });
}
