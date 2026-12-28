// The transcript's cards of the browser tools: a line each, and on the one that opened a page the way to the pane.

import { CodeSnippet, FileCard } from "@earendil-works/elanor-react";
import { agentTool, type FacetSelf } from "@earendil-works/pi-roam/v1";
import { PublicIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CardCall, type ItemCall, toolCard, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { BROWSER_SWITCHES, BrowserToolsKind } from "./contract.ts";
import { BrowserPane, useBrowser } from "./contract.web.ts";
import { messages } from "./messages.ts";

export function browserToolCards(self: FacetSelf): void {
	for (const verb of BROWSER_SWITCHES) {
		toolCard(self, agentTool(BrowserToolsKind.name, verb), {
			describe({ args }) {
				// Never show what was typed: it may be private.
				const value = args.kind === "object" && verb !== "type" ? args.value : {};
				const about = value.url ?? value.go ?? value.ref ?? value.key ?? value.text;
				const object = typeof about === "string" ? `${verb} ${about.slice(0, 100)}` : verb;
				return { kind: "command", verb: messages.message("card", object), object };
			},
			summary: (count, place) => ({ message: messages.message("cards", count, place), count }),
			detail: Output,
			callDetail: Output,
			...(verb === "open" ? { result: OpenPane, standalone: true, item: OpenPane } : {}),
		});
	}
}

function Output({ call }: { readonly call: ItemCall }) {
	const text = call.output || call.error;
	return text ? <CodeSnippet>{text}</CodeSnippet> : null;
}

function OpenPane({ call }: { call: CardCall }) {
	const { t } = useMessages(messages);
	const side = useSessionSide();
	if (!useBrowser(call.session) || side === undefined) return null;
	const open = () => side.open(BrowserPane);
	return (
		<FileCard.Root>
			<FileCard.Icon>
				<PublicIcon />
			</FileCard.Icon>
			<FileCard.Title render={<button data-browser-open="" onClick={open} type="button" />}>
				{t("title")}
			</FileCard.Title>
			<FileCard.Description>{t("openPane")}</FileCard.Description>
		</FileCard.Root>
	);
}
