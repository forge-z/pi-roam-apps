import { canInstallLibraries, installLibraries } from "./libraries.ts";
import { pluginFile } from "@earendil-works/chord/plugins";
import { BrowserHost } from "./host.ts";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { findChrome } from "./chrome.ts";

import { cache, managedChrome } from "./managed.ts";

export function downloadCommand(home: string, base = pluginFile("package.json")) {
	const require = createRequire(base);
	const manifest = require.resolve("playwright-core/package.json");
	if (require(manifest).version !== "1.66.1") throw Error("Installer dependency mismatch");
	return {
		args: [join(dirname(manifest), "cli.js"), "install", "--no-shell", "chromium"],
		env: { HOME: home, PATH: "/usr/bin:/bin", LANG: "C.UTF-8", PLAYWRIGHT_BROWSERS_PATH: cache(home) },
	};
}
async function download(home: string) {
	const { args, env } = downloadCommand(home);
	await mkdir(cache(home), { recursive: true, mode: 0o700 });
	await new Promise<void>((resolve, reject) => {
		const child = spawn(process.execPath, args, { cwd: cache(home), env, stdio: "ignore", detached: true });
		const timeout = setTimeout(() => {
			if (child.pid)
				try {
					process.kill(-child.pid, "SIGKILL");
				} catch {}
		}, 600000);
		child.once("error", () => {
			clearTimeout(timeout);
			reject(Error("Installer unavailable"));
		});
		child.once("close", (code) => {
			clearTimeout(timeout);
			if (code === 0) resolve();
			else reject(Error("Download failed"));
		});
	});
}

// Exercise a real renderer with the production launch flags, not just --version.
export async function probe(executable: string) {
	const home = await mkdtemp(join(tmpdir(), "browser-check-"));
	const host = new BrowserHost({
		home,
		pi: () => ({ hosts: new Set(), port: undefined }),
		executable: () => executable,
	});
	try {
		const { tab } = await host.tab("check");
		await tab.settle();
		if (!(await tab.picture())) return "failed";
		return "ready";
	} catch (error) {
		const reason = error instanceof Error ? error.message : "";
		if (reason.includes("sandbox")) return "sandbox";
		if (reason.includes("Linux libraries")) return "libraries";
		return "failed";
	} finally {
		await host.stop();
		await rm(home, { recursive: true, force: true });
	}
}

export class Installer {
	readonly home: string;
	readonly setting: () => string | undefined;
	readonly operations: {
		find?: (home: string) => Promise<string | undefined>;
		canInstallLibraries?: typeof canInstallLibraries;
		installLibraries?: typeof installLibraries;
		download: typeof download;
		probe: typeof probe;
		supported: () => boolean;
	};
	#busy = false;
	#result: string | undefined;
	constructor(
		home: string,
		setting: () => string | undefined,
		operations: Installer["operations"] = {
			download,
			canInstallLibraries,
			installLibraries,
			probe,
			supported: () => process.platform === "linux" && process.arch === "x64" && process.getuid?.() !== 0,
		},
	) {
		this.home = home;
		this.setting = setting;
		this.operations = operations;
	}
	async status() {
		if (this.#busy) return "installing";
		const setting = this.setting();
		const existing = this.operations.find
			? await this.operations.find(this.home)
			: await findChrome(setting, this.home);
		if (this.#busy) return "installing";
		if (existing) return existing === (await managedChrome(this.home)) ? (this.#result ?? "managed") : "present";
		if (setting !== undefined) return "configured";
		if (!this.operations.supported()) return "unsupported";
		return this.#result === "download" ? "download" : "missing";
	}
	async install(allowDownload: boolean, libraries = false) {
		const state = await this.status();
		if (libraries && (allowDownload || !["local", "localFailed"].includes(state))) return state;
		if (!allowDownload && (state === "missing" || state === "download")) return state;
		if (this.#busy) return "installing";
		if (
			!["missing", "download", "libraries", "sandbox", "failed", "managed", "local", "localFailed"].includes(state) ||
			!this.operations.supported() ||
			this.setting() !== undefined
		)
			return state;
		this.#busy = true;
		void this.#run(allowDownload, libraries);
		return "installing";
	}
	async #run(allowDownload: boolean, libraries: boolean) {
		try {
			if (libraries) {
				if (!this.operations.installLibraries) throw Error("Unsupported");
				await this.operations.installLibraries(this.home);
			}
			if (allowDownload && !(await managedChrome(this.home))) await this.operations.download(this.home);
			const executable = await managedChrome(this.home);
			this.#result = executable ? await this.operations.probe(executable) : "download";
			if (this.#result === "libraries" && (await this.operations.canInstallLibraries?.()))
				this.#result = libraries ? "libraries" : "local";
		} catch {
			this.#result = libraries ? "localFailed" : "download";
		} finally {
			this.#busy = false;
		}
	}
}
