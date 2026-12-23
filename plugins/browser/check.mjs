// Optional smoke test, not run on installation. A clean browser and about:blank only.
import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { BrowserHost } from "./host.ts";
import { findChrome } from "./chrome.ts";
const executable = await findChrome(process.argv[2], homedir());
if (!executable) {
	console.error("Chromium missing. Install it in the server image before enabling Browser.");
	process.exitCode = 1;
} else if (process.getuid?.() === 0) {
	console.error("Run this check as the non-root Pi user.");
	process.exitCode = 1;
} else {
	const home = await mkdtemp(join(tmpdir(), "browser-check-"));
	const host = new BrowserHost({
		home,
		pi: () => ({ hosts: new Set(), port: undefined }),
		executable: () => executable,
	});
	try {
		const { tab } = await host.tab("check");
		await tab.settle();
		if (!(await tab.picture())) throw Error("No screenshot");
		console.log("Chromium started and captured the blank tab.");
	} catch {
		console.error("Chromium failed. Check runtime libraries, sandbox permissions and memory.");
		process.exitCode = 1;
	} finally {
		await host.stop();
		await rm(home, { recursive: true, force: true });
	}
}
