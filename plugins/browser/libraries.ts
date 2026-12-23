// Optional private runtime for the plugin-managed browser. No apt/dpkg system transaction.
import { execFile } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { managedChrome } from "./managed.ts";

const run = promisify(execFile);
const packages =
	`libglib2.0-0t64 libnspr4 libnss3 libatk1.0-0t64 libatk-bridge2.0-0t64 libdbus-1-3 libcups2t64 libxcb1 libxkbcommon0 libasound2t64 libgbm1 libx11-6 libxext6 libcairo2 libpango-1.0-0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libatspi2.0-0t64 fonts-liberation`.split(
		" ",
	);
const keyring = "/usr/share/keyrings/debian-archive-keyring.gpg";
const sources = `deb [signed-by=${keyring}] https://deb.debian.org/debian trixie main
deb [signed-by=${keyring}] https://deb.debian.org/debian-security trixie-security main
`;
export async function canInstallLibraries() {
	if (process.platform !== "linux" || process.arch !== "x64" || !process.getuid?.()) return false;
	try {
		const os = await readFile("/etc/os-release", "utf8");
		if (!/^ID=debian$/m.test(os) || !/^VERSION_CODENAME=trixie$/m.test(os)) return false;
		for (const file of [keyring, "/usr/bin/apt-get", "/usr/bin/dpkg-deb"]) await access(file);
		return true;
	} catch {
		return false;
	}
}
function runtime(executable: string) {
	return join(dirname(dirname(executable)), "runtime-trixie");
}
export async function libraryEnv(executable: string, profile: string): Promise<Record<string, string>> {
	if (!executable.endsWith("/.cache/forge-browser/chromium-1260/chrome-linux64/chrome")) return {};
	const root = runtime(executable);
	try {
		await access(join(root, "fonts.conf"));
	} catch {
		return {};
	}
	return {
		LD_LIBRARY_PATH: join(root, "usr/lib/x86_64-linux-gnu"),
		FONTCONFIG_FILE: join(root, "fonts.conf"),
		XKB_CONFIG_ROOT: join(root, "usr/share/X11/xkb"),
		XDG_CACHE_HOME: profile,
	};
}
export async function installLibraries(home: string) {
	const executable = await managedChrome(home);
	if (!executable || !(await canInstallLibraries()) || !/^\/[a-zA-Z0-9_.\/-]+$/.test(home))
		throw Error("Unsupported runtime");
	if ((await libraryEnv(executable, home)).LD_LIBRARY_PATH) return;
	const target = runtime(executable),
		temp = await mkdtemp(join(dirname(target), ".setup-"));
	try {
		for (const path of ["empty", "lists/partial", "archives/partial", "runtime"])
			await mkdir(join(temp, path), { recursive: true, mode: 0o700 });
		await writeFile(join(temp, "status"), await readFile("/var/lib/dpkg/status"));
		const config = join(temp, "isolated.conf");
		// Ignore machine-specific apt hooks, sources, proxies and package caches. Keep signature and expiry checks.
		await writeFile(config, `Dir::Etc::parts "${temp}/empty"; Dir::Etc::main "-";`);
		await writeFile(join(temp, "sources.list"), sources);
		const options = {
			cwd: temp,
			env: { PATH: "/usr/bin:/bin", HOME: temp, LANG: "C", APT_CONFIG: config },
			timeout: 180000,
		};
		const apt = (...args: string[]) =>
			run(
				"/usr/bin/apt-get",
				[
					"-o",
					`Dir::State::status=${temp}/status`,
					"-o",
					`Dir::State::extended_states=${temp}/extended_states`,
					"-o",
					`Dir::Etc::sourcelist=${temp}/sources.list`,
					"-o",
					`Dir::Etc::sourceparts=${temp}/empty`,
					"-o",
					`Dir::State::lists=${temp}/lists`,
					"-o",
					`Dir::Cache::archives=${temp}/archives`,
					"-o",
					"Dir::Cache::pkgcache=",
					"-o",
					"Dir::Cache::srcpkgcache=",
					"-o",
					"Acquire::Languages=none",
					"-o",
					"APT::Update::Error-Mode=any",
					"-o",
					"Acquire::AllowInsecureRepositories=false",
					...args,
				],
				options,
			);
		await apt("update");
		await apt("--download-only", "--no-install-recommends", "--no-remove", "-y", "install", ...packages);
		const archives = (await readdir(join(temp, "archives"))).filter((file) => file.endsWith(".deb"));
		if (!archives.length || archives.some((file) => file.startsWith("libc6_"))) throw Error("Incompatible base image");
		// Only unpack the signed repository's package payloads. Never run maintainer scripts.
		for (const file of archives)
			await run("/usr/bin/dpkg-deb", ["--extract", join(temp, "archives", file), join(temp, "runtime")], options);
		await writeFile(
			join(temp, "runtime", "fonts.conf"),
			'<fontconfig><dir prefix="relative">usr/share/fonts</dir><cachedir prefix="xdg">fontconfig</cachedir></fontconfig>',
		);
		await rename(join(temp, "runtime"), target);
	} finally {
		await rm(temp, { recursive: true, force: true });
	}
}
