import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { Installer, downloadCommand } from "./installer.ts";
import { cache, managedChrome } from "./managed.ts";
import { findChrome } from "./chrome.ts";
async function fixture(t) {
	const home = await mkdtemp(join(tmpdir(), "setup-test-"));
	t.after(() => rm(home, { recursive: true, force: true }));
	const dir = join(cache(home), "chromium-1260");
	const exe = join(dir, "chrome-linux64", "chrome");
	const download = async () => {
		await mkdir(dirname(exe), { recursive: true });
		await writeFile(exe, "", { mode: 0o700 });
		assert.equal(await managedChrome(home), undefined);
		await writeFile(join(dir, "INSTALLATION_COMPLETE"), "");
	};
	return { home, exe, download };
}
async function finished(installer) {
	for (let i = 0; i < 100; i++) {
		const result = await installer.status();
		if (result !== "installing") return result;
		await sleep(10);
	}
	assert.fail("installer did not settle");
}
test("private cache is reusable; explicit settings take precedence", async (t) => {
	const { home, download, exe } = await fixture(t);
	await download();
	assert.equal(await managedChrome(home), exe);
	assert.equal(await findChrome(join(home, "absent"), home), undefined);
	const installer = new Installer(home, () => undefined, {
		download: assert.fail,
		probe: assert.fail,
		supported: () => true,
	});
	assert.equal(await installer.status(), (await findChrome(undefined, home)) === exe ? "managed" : "present");
});
test("one opt-in download, blank-tab probe and retry without redownloading", async (t) => {
	const { home, exe, download } = await fixture(t);
	let downloads = 0,
		checks = 0;
	const installer = new Installer(home, () => undefined, {
		find: managedChrome,
		supported: () => true,
		download: async () => {
			downloads++;
			await download();
		},
		probe: async (path) => {
			assert.equal(path, exe);
			return ++checks === 1 ? "libraries" : "ready";
		},
	});
	assert.equal(await installer.status(), "missing");
	assert.equal(await installer.install(false), "missing");
	assert.equal(downloads, 0);
	await Promise.all([installer.install(true), installer.install(true)]);
	assert.equal(await finished(installer), "libraries");
	await installer.install(true);
	assert.equal(await finished(installer), "ready");
	assert.equal(downloads, 1);
	assert.equal(checks, 2);
});
test("unsupported platform, bad override and download errors fail closed", async (t) => {
	const { home } = await fixture(t);
	const ops = {
		find: managedChrome,
		download: async () => {
			throw Error("private diagnostic");
		},
		supported: () => false,
		probe: assert.fail,
	};
	const installer = new Installer(home, () => undefined, ops);
	assert.equal(await installer.install(true), "unsupported");
	ops.supported = () => true;
	assert.equal(await new Installer(home, () => join(home, "absent"), ops).install(true), "configured");
	await installer.install(true);
	assert.equal(await finished(installer), "download");
});
test("pinned CLI, fixed arguments, no inherited secrets or elevated dependency installer", () => {
	const { args, env } = downloadCommand(tmpdir(), fileURLToPath(import.meta.url));
	assert.deepEqual(args.slice(1), ["install", "--no-shell", "chromium"]);
	assert.deepEqual(Object.keys(env).sort(), ["HOME", "LANG", "PATH", "PLAYWRIGHT_BROWSERS_PATH"]);
	const preview = execFileSync(process.execPath, [...args, "--dry-run"], { env, encoding: "utf8" });
	assert.match(preview, /chromium-1260/);
	assert.doesNotMatch(preview, /headless.shell/i);
});

test("libraries need a separate approval; retry cannot change the sandbox", async (t) => {
	const { home, download } = await fixture(t);
	await download();
	let count = 0;
	const installer = new Installer(home, () => undefined, {
		find: managedChrome,
		download: assert.fail,
		supported: () => true,
		probe: async () => (count ? "sandbox" : "libraries"),
		canInstallLibraries: async () => true,
		installLibraries: async () => {
			count++;
		},
	});
	assert.equal(await installer.install(false, true), "managed");
	await installer.install(false);
	assert.equal(await finished(installer), "local");
	await installer.install(true, true);
	assert.equal(count, 0);
	await installer.install(false, true);
	assert.equal(await finished(installer), "sandbox");
	await installer.install(false, true);
	assert.equal(count, 1);
});
test("private runtime is scoped to the managed executable, never inherited by other binaries", async (t) => {
	const { home, exe } = await fixture(t);
	const { libraryEnv } = await import("./libraries.ts");
	assert.deepEqual(await libraryEnv(exe, home), {});
	const root = join(dirname(dirname(exe)), "runtime-trixie");
	await mkdir(root, { recursive: true });
	await writeFile(join(root, "fonts.conf"), "");
	assert.equal((await libraryEnv(exe, home)).LD_LIBRARY_PATH, join(root, "usr/lib/x86_64-linux-gnu"));
	assert.deepEqual(await libraryEnv(join(home, "chrome"), home), {});
});
