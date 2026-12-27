// The Browser pane's token: a tool card, or another plugin's page part, opens the pane with it.

import { ThingsList, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { available, BrowserToolsKind } from "./contract.ts";
import { plugin, useHeld } from "@earendil-works/pi-roam/v1/web";

export function useBrowser(workspace: WorkspaceId | undefined) {
	const hold = useHeld(ThingsList, workspace ? { workspace, kind: BrowserToolsKind.name, from: "" } : undefined, [
		"list",
	]);
	return hold.kind === "ready" && hold.held.data.list.rows.some(available);
}

/** The Browser pane of a session. It shows the session's one browser, so its value says nothing. */
export const BrowserPane = plugin("forge.browser").sidePart<string | undefined>("pane");
