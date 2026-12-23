// Optional sandboxed integration test. Fulfill every request locally, with fixtures only.
import assert from "node:assert/strict";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { chromium } from "playwright-core";
import { findChrome } from "./chrome.ts";
import { Tab } from "./tab.ts";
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
	const url = "https://login.example/form";
	let calls = 0,
		unexpected = false,
		correct = false;
	await page.route("**/*", async (route) => {
		const req = route.request();
		if (req.url() === url && req.method() === "GET")
			return route.fulfill({
				contentType: "text/html",
				body: `<form action="/session" method="post"><input name="email" type="email"><input name="secret" type="password"></form><script>window.fetch=()=>{throw new Error('page fetch should not run')}</script>`,
			});
		if (req.url() === "https://login.example/session" && req.method() === "POST") {
			calls++;
			correct = req.postData() === "email=synthetic&secret=fixture";
			return route.fulfill({ status: 307, headers: { location: "https://other.example/redirect" } });
		}
		unexpected = true;
		return route.abort();
	});
	await page.goto(url);
	const tab = new Tab(
		{ id: "t1", session: "fixture", target: "fixture" },
		(method, args) => cdp.send(method, args),
		{},
		() => {},
	);
	const loader = await tab.documentId();
	const shape = await tab.signIn(loader, url);
	assert.equal(typeof shape, "string");
	assert.equal(
		await tab.signIn(loader, url, { shape, user: "synthetic", password: "fixture", valid: async () => true }),
		true,
	);
	assert.equal(calls, 1);
	assert.equal(correct, true);
	assert.equal(unexpected, false);
	assert.equal(await page.locator("input").evaluateAll((nodes) => nodes.every((node) => !node.value)), true);
	console.log("Sandboxed sign-in fixture passed. No redirected POST or DOM values.");
} finally {
	await engine?.close();
	await rm(home, { recursive: true, force: true });
}
