import { Button, Text } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState, useRef } from "react";
import { Setup } from "./own.ts";
const none = [] as const;
const labels: Record<string, string> = {
	starting: "Starting setup…",
	managed: "Chromium is installed. Check that it can start.",
	local: "Chromium needs additional Linux libraries.",
	localFailed: "Library setup failed. Check Debian repository access and disk space.",
	missing: "Chromium is not installed on this machine.",
	configured: "Check the executable in forge.browser.json.",
	unsupported: "Install Chromium on the host. Automatic setup requires non-root Linux x64.",
	installing: "Preparing Chromium…",
	download: "Installation failed. Check plugin dependencies, network and disk space.",
	libraries: "Chromium needs additional Linux libraries. Ask the server operator.",
	sandbox: "Chromium could not start with its sandbox. Check host permissions.",
	failed: "Chromium could not open a blank tab. Check the host runtime.",
	ready: "Chromium is ready. Enter an address above.",
	unavailable: "Browser setup unavailable.",
};
export function SetupView({ session }: { session: SessionId }) {
	const hold = useHeld(Setup, { session }, none);
	const api = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction(api);
	const request = useRef(action.overlap);
	request.current = action.overlap;
	const [status, set] = useState("");
	useEffect(() => {
		if (!api || (status !== "" && status !== "installing")) return;
		let active = true,
			timer: ReturnType<typeof setTimeout> | undefined;
		const check = async () => {
			const result = await request.current((ctx) => api.status({}, ctx));
			if (!active) return;
			const next = result.kind === "done" ? result.value : "unavailable";
			if (next === "installing" && status === "installing") timer = setTimeout(check, 2000);
			else set(next);
		};
		if (status === "installing") timer = setTimeout(check, 2000);
		else void check();
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [api, status]);
	if (!api || !labels[status]) return null;
	const download = status === "missing" || status === "download";
	const libraries = status === "local" || status === "localFailed";
	const retry = ["managed", "sandbox", "libraries", "failed"].includes(status);
	return (
		<>
			<Text role="status">{labels[status]}</Text>
			{(download || retry || libraries) && (
				<Button
					hierarchy="secondary"
					onClick={async () => {
						if (
							download &&
							!confirm(
								"Download Chromium and FFmpeg from Playwright to this Pi? This uses several hundred MB. No system packages or permissions will be changed.",
							)
						)
							return;
						if (
							libraries &&
							!confirm(
								"Download and unpack signed Debian runtime packages into the local browser cache? Allow several hundred MB. No system packages or permissions will be changed.",
							)
						)
							return;
						set("starting");
						const result = await action.run((ctx) => api.install({ download, libraries }, ctx));
						set(result.kind === "done" ? result.value : "unavailable");
					}}
				>
					{libraries
						? "Install libraries"
						: download
							? "Install Chromium"
							: status === "managed"
								? "Check Chromium"
								: "Check again"}
				</Button>
			)}
		</>
	);
}
