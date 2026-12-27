import { notifyHandback } from "./handback.ts";
import { serveLogin, submitApproved } from "./login.ts";
import { requirePrivate } from "./private.ts";
// The browser on the server: the running host, the live view's socket for people, and the agents' object.

import {
	type Ctx,
	checkValue,
	contribute,
	defineFacet,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	SessionId,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { type Host } from "@earendil-works/pi-roam/v1";
import {
	ServerRuntime,
	admitOwner,
	Http,
	type HttpRequest,
	type WebSocketHandle,
} from "@earendil-works/pi-roam/v1/server";
import { agentsHoldWork } from "@earendil-works/pi-roam/v1/server/control";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { admitPerson, admitWorker, followAccess } from "./access.ts";
import { act } from "./agent-acts.ts";
import { BROWSER_SWITCHES, BrowserToolsKind } from "./contract.ts";
import type { BrowserHost } from "./host.ts";
import { messages } from "./messages.ts";
import { Setup, BrowserTools, BrowserView } from "./own.ts";
import { Pane } from "./pane.ts";
import { browserPlugin } from "./plugin.ts";
import { RunningBrowser, runningOr, serveRunning } from "./running.ts";
import { Refused } from "./tab.ts";
import { CLOSE_ACCESS, CLOSE_FORBIDDEN, CLOSE_RESTART, VIEW_PATH, viewPath } from "./wire.ts";

const Switches = browserPlugin.thingValue(BrowserToolsKind, "switches", {
	...switchesValue(BROWSER_SWITCHES),
	version: 2,
	migrate: (old, from) => {
		if (from !== 1 || !Array.isArray(old) || !old.every((x) => typeof x === "string"))
			throw Error("Unexpected Browser switch state");
		return old as string[];
	},
});

export default defineFacet((host) => {
	serveToolSwitches(host, BrowserToolsKind, BROWSER_SWITCHES, Switches);
	serveRunning(host);
	serveLogin(host);
	host.serve(
		Setup,
		({ session }, _principal, _admitted, self) => {
			const running = self.registry(RunningBrowser);
			async function installer(ctx: Ctx<PiRoamPrincipal>) {
				await requirePrivate(session, ctx);
				const access = await followAccess(session, ctx);
				try {
					if (access.access !== "use") throw forbidden("Browser setup requires machine access.");
				} finally {
					access.stop();
				}
				return runningOr(running.value).installer;
			}
			return {
				status: async (_, ctx) => (await installer(ctx)).status(),
				install: async ({ download, libraries }, ctx) => (await installer(ctx)).install(download, libraries),
			};
		},
		{ admit: admitOwner, untraced: true },
	);

	host.serve(
		BrowserView,
		({ session }, _principal, _admitted, self) => {
			const signIns = self.get(SignIns, {});
			return {
				// Read is enough: the socket asks what the person may do, and follows it.
				attach: async (_args, ctx) => {
					await requirePrivate(session, ctx);
					const caller = ctx.principal;
					if (caller?.kind !== "person" || caller.signIn === undefined)
						throw forbidden("browser: the live view needs a sign-in", { message: messages.message("noSignIn") });
					return signIns.urlToken({ signIn: caller.signIn, path: viewPath(session) }, ctx);
				},
			};
		},
		{ admit: admitPerson, untraced: true },
	);

	host.serve(
		BrowserTools,
		({ session }, _principal, _admitted, self) => {
			const running = self.registry(RunningBrowser);
			const work = async (ctx: Ctx<PiRoamPrincipal>) => {
				await requirePrivate(session, ctx);
				if (!(await agentsHoldWork(session, ctx)))
					throw forbidden("browser: this session's agents may not work on This device, where the browser runs");
			};
			return {
				act: async (ask, ctx) => {
					await work(ctx);
					try {
						const host = runningOr(running.value);
						const answer = await host.agentRequest(session, async () => {
							const result =
								ask.do === "login"
									? await submitApproved(host, session, ask.origin, ctx, () => work(ctx))
									: await act(host, session, ask, ctx.abortSignal);
							await work(ctx);
							return result;
						});
						return answer;
					} catch (error) {
						if (error instanceof Refused) throw invalid("args", `browser: ${error.message}`);
						throw error;
					}
				},
				picture: async ({ pick }, ctx) => {
					await work(ctx);
					const jpeg = running.value?.find(session)?.pictureOf(pick);
					return jpeg === undefined ? {} : { jpeg };
				},
				may: async (_args, ctx) => {
					await requirePrivate(session, ctx);
					return { may: await agentsHoldWork(session, ctx) };
				},
			};
		},
		{ admit: admitWorker, untraced: true },
	);

	contribute(host, browserPlugin.id("view-socket"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const running = self.registry(RunningBrowser);
		self.contribute(Http, {
			sockets: {
				[`${VIEW_PATH}/:session`]: (socket, request, ctx) =>
					attach(socket, request, running.value, ctx, runtime.value.host),
			},
		});
	});
});

/** Shows a session's browser on `socket` as the person it is signed in as, for as long as their access stays the same. */
async function attach(
	socket: WebSocketHandle,
	request: HttpRequest,
	browser: BrowserHost | null,
	ctx: Ctx,
	host: Pick<Host<PiRoamPrincipal>, "root">,
): Promise<void> {
	const { session } = request.params;
	if (session === undefined || checkValue(SessionId, session) !== undefined || ctx.principal?.kind !== "person")
		return socket.close(CLOSE_FORBIDDEN, "forbidden");
	if (browser === null) return socket.close(CLOSE_RESTART, "restart");
	const cleanup = (stop: () => void) => {
		if (socket.readyState !== socket.OPEN) stop();
		else socket.once("close", stop);
	};
	// Hiding the pane cuts off input without handing back control or destroying the session's tabs.
	const disabled = () => socket.close(CLOSE_FORBIDDEN, "forbidden");
	const revoke = () => {
		disabled();
		void browser.close(session).catch(() => {});
	};
	try {
		await requirePrivate(session as SessionId, ctx as Ctx<PiRoamPrincipal>, { cleanup, revoke, disabled });
	} catch {
		return socket.close(CLOSE_FORBIDDEN, "forbidden");
	}
	if (socket.readyState !== socket.OPEN) return;
	const followed = await followAccess(session as SessionId, ctx).catch(() => undefined);
	if (!followed) return socket.close(CLOSE_FORBIDDEN, "forbidden");
	if (followed.access === "none" || socket.readyState !== socket.OPEN) {
		followed.stop();
		return socket.close(CLOSE_FORBIDDEN, "forbidden");
	}
	socket.once("close", () => followed.stop());
	followed.onChange((now) =>
		now === "none" ? socket.close(CLOSE_FORBIDDEN, "forbidden") : socket.close(CLOSE_ACCESS, "access"),
	);
	const principal = ctx.principal as PiRoamPrincipal;
	new Pane(socket, browser, session, followed.access === "use", (current) =>
		notifyHandback(host, session as SessionId, principal, ctx, current),
	);
}
