import { randomUUID } from "node:crypto";
import {
	type Context,
	type Host,
	type PiRoamPrincipal,
	type SessionId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { requirePrivate } from "./private.ts";
import { browserPlugin } from "./plugin.ts";

// Only a fixed event crosses into the session. No page text, login result or human impersonation.
export async function notifyHandback(
	host: Pick<Host<PiRoamPrincipal>, "root">,
	session: SessionId,
	principal: PiRoamPrincipal,
	context: Context,
	current: () => boolean,
) {
	if (principal.kind !== "person" || !current()) return;
	// Allow a cold session to start under load. One budget, one attempt: a timeout
	// during send is not proof that the session did not accept the event.
	const timeout = AbortSignal.timeout(30_000);
	const bounded = withAbortSignal(
		context.abortSignal ? AbortSignal.any([timeout, context.abortSignal]) : timeout,
		context,
	);
	await host.root(async (server) => {
		const control = await server.get(SessionControl, { session });
		if (!current()) return;
		// Resolve access under the socket's owner, never under the server identity used for delivery.
		const access = await host.root((ctx) => requirePrivate(session, ctx), bounded, { principal });
		if (!current()) return;
		bounded.abortSignal?.throwIfAborted();
		if (!access.ticks.includes("send")) throw Error("Session send permission required");
		await control.send(
			{
				author: { kind: "plugin", plugin: browserPlugin.name, name: "Pi Browser" },
				requestId: randomUUID(),
				whenBusy: "followUp",
				text: "Browser control returned.",
			},
			server,
		);
	}, bounded);
}
