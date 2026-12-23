import { notifyHandback } from "./handback.ts";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { viewPath } from "./wire.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { testServer, testHarness, TEST_MODEL_PROVIDER, owner, person } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { BrowserView, Login, Setup } from "./own.ts";
const path = fileURLToPath(new URL("./", import.meta.url));
test("owner-only session pane, agent and no-login fallback", { timeout: 50000 }, async (t) => {
	const server = await testServer({ plugins: [path, TEST_MODEL_PROVIDER] }, ctx);
	let h;
	t.after(async () => {
		try {
			await h?.close(ctx);
		} finally {
			await server.close(ctx);
		}
	});
	h = await testHarness(server, { plugins: [path] }, ctx);
	const admin = await owner(server, ctx),
		other = await person(server, { name: "Guest" }, ctx);
	const run = async (who, fn) => (await server.client(who, ctx)).root(fn, ctx);
	const session = h.session;
	const attach = (who) => run(who, async (root) => (await root.get(BrowserView, { session })).attach({}, root));
	assert.ok((await attach(admin)).url);
	const { url } = await server.host.root(async (root) => {
		const auth = await root.get(SignIns, {});
		const { person, name } = admin;
		const { signIn } = await auth.issue(
			{ person, name, provider: "test", subject: person, label: "test", kind: "browser" },
			root,
		);
		return auth.urlToken({ signIn, path: viewPath(session) }, root);
	}, ctx);
	const ws = new WebSocket(new URL(url, `ws://127.0.0.1:${server.port}`));
	t.after(() => ws.close());
	const closed = new Promise((resolve) => (ws.onclose = resolve));
	const state = await Promise.race([
		new Promise((resolve) => (ws.onmessage = (e) => resolve(JSON.parse(e.data)))),
		closed,
	]);
	assert.equal(state.type, "state");
	const setup = (who, op) =>
		run(who, async (root) =>
			(await root.get(Setup, { session }))[op](op === "install" ? { download: false } : {}, root),
		);
	assert.match(await setup(admin, "status"), /^(missing|present|unsupported)$/);
	await assert.rejects(setup(other, "install"));
	await assert.rejects(attach(other));
	const options = (who) =>
		run(who, async (root) =>
			(await root.get(Login, { session })).options({ origin: "https://test.example", tab: "t1" }, root),
		);
	assert.equal((await options(admin)).items.length, 0);
	const approve = (who) =>
		run(who, async (root) =>
			(await root.get(Login, { session })).grant({ days: 30, ticket: "stale", id: "fake" }, root),
		);
	await assert.rejects(approve(other));
	assert.match(await approve(admin), /expired/);
	await assert.rejects(options(other));
	const script = async (code) => {
		h.respond([
			fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("Done.")]),
		]);
		await h.ask("Check the empty browser.", ctx);
		return h.results().at(-1).text;
	};
	const command = "return await tools.forge__browser__tools__snapshot({})";
	assert.match(
		await script(`return await tools.forge__browser__tools__login({origin:"https://example.org"})`),
		/not submitted/,
	);
	assert.match(await script(command), /no page is open/i);
	await run(admin, async (root) =>
		withTicks(await root.get(Workspace, { workspace: h.workspace }), "share").setRole(
			{ party: { kind: "person", person: other.person }, role: "viewer" },
			root,
		),
	);
	await closed;
	await assert.rejects(notifyHandback(server.host, session, admin, ctx, () => true));
	await assert.rejects(setup(admin, "install"));
	await assert.rejects(attach(other));
	await assert.rejects(attach(admin));
	assert.match(await script(command), /owner-only|forbidden|denied/i);
});
