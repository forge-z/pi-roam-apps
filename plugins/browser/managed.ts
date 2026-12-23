import { access, constants } from "node:fs/promises";
import { join } from "node:path";

// Keep Playwright's GC and partial downloads out of the user's existing cache.
export const cache = (home: string) => join(home, ".cache", "forge-browser");
export async function managedChrome(home: string) {
	const directory = join(cache(home), "chromium-1260");
	const path = join(directory, "chrome-linux64", "chrome");
	try {
		await access(join(directory, "INSTALLATION_COMPLETE"));
		await access(path, constants.X_OK);
		return path;
	} catch {
		return undefined;
	}
}
