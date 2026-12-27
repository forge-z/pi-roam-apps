// Trusted Pi server code only. The page receives labels and a single-use ticket, not credentials.
import { channel } from "node:diagnostics_channel";
import { randomUUID } from "node:crypto";
import { type Ctx, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { followAccess } from "./access.ts";
import { Login } from "./own.ts";
import { requirePrivate } from "./private.ts";
import { RunningBrowser } from "./running.ts";
import type { SessionBrowser } from "./session-browser.ts";
import type { BrowserHost } from "./host.ts";
import type { Tab } from "./tab.ts";

type Page = Ctx<PiRoamPrincipal>;
type Choice = { id: string; revision: string; name: string };
type Adapter = {
	grantDays?: number;
	grant?: (
		ctx: Page,
		session: string,
		choice: { days: 30; origin: string; id: string; revision: string; url: string; shape: string },
	) => Promise<boolean>;
	revoke?: (ctx: Page, session: string, origin: string) => Promise<void>;
	allowed?: (ctx: Page, session: string, origin: string) => Promise<boolean>;
	submit?: (
		ctx: Page,
		origin: string,
		url: string,
		use: (shape: string, user: string, password: string, valid: () => Promise<boolean>) => Promise<boolean>,
	) => Promise<boolean>;
	choices(ctx: Page, origin: string, session: string): Promise<Choice[]>;
	fill(
		ctx: Page,
		choice: { id: string; revision: string; origin: string },
		apply: (u: string, p: string) => Promise<boolean>,
		session: string,
	): Promise<boolean>;
};
function adapter() {
	const all: Adapter[] = [];
	channel("forge.logins.browser.v1").publish(all);
	return all.length === 1 ? all[0] : undefined;
}
type Request = {
	ticket: string;
	expires: number;
	items: Choice[];
	browser: SessionBrowser;
	tab: Tab;
	origin: string;
	url: string;
	generation: number;
	loader: string;
	shape: string;
};
export function serveLogin(host: FacetHost<PiRoamPrincipal>) {
	host.serve(
		Login,
		({ session }, _principal, _admitted, self) => {
			const running = self.registry(RunningBrowser);
			let pending: Request | undefined;
			const eligible = async (ctx: Page) => {
				await requirePrivate(session, ctx);
				const access = await followAccess(session, ctx);
				try {
					return access.access === "use";
				} finally {
					access.stop();
				}
			};
			const ready = (request: Request) => {
				const host = running.value,
					browser = host?.find(session);
				return (
					host?.logins === true &&
					!host.busy(session) &&
					browser === request.browser &&
					browser.taken &&
					!browser.filling &&
					browser.generation === request.generation &&
					browser.active === request.tab &&
					request.tab.url === request.url &&
					!request.tab.loading &&
					Date.now() < request.expires
				);
			};
			const none = { ticket: "", items: [], action: "", allowed: false };
			return {
				options: async ({ tab, origin }, ctx) => {
					pending = undefined;
					try {
						const broker = adapter();
						const host = running.value,
							browser = host?.find(session),
							active = browser?.active;
						if (
							!host?.logins ||
							!broker ||
							!browser ||
							!active ||
							active.id !== tab ||
							!origin.startsWith("https://") ||
							new URL(active.url).origin !== origin ||
							!(await eligible(ctx))
						)
							return none;
						const req: Request = {
							ticket: randomUUID(),
							expires: Date.now() + 45000,
							items: [],
							browser,
							tab: active,
							generation: browser.generation,
							url: active.url,
							origin,
							loader: "",
							shape: "",
						};
						if (!ready(req)) return none;
						req.loader = await active.documentId();
						if (!req.loader) return none;
						req.items = await broker.choices(ctx, origin, session);
						const allowed = (await broker.allowed?.(ctx, session, origin)) ?? false;
						const shape =
							broker.grantDays === 30 && broker.grant && req.items.length
								? await active.signIn(req.loader, req.url).catch(() => false)
								: false;
						req.shape = typeof shape === "string" ? shape : "";
						const action = req.shape ? JSON.parse(req.shape)[0] : "";
						if (!(await eligible(ctx)) || !ready(req)) return none;
						pending = req;
						return { ticket: req.ticket, action, allowed, items: req.items.map(({ id, name }) => ({ id, name })) };
					} catch {
						return none;
					}
				},
				revoke: async ({ origin }, ctx) => {
					pending = undefined;
					const broker = adapter();
					if (!broker?.revoke || !(await eligible(ctx))) return "Unable to revoke.";
					await broker.revoke(ctx, session, origin);
					return "Agent sign-in revoked. Sign out separately to end an existing session.";
				},
				grant: async ({ ticket, id, days }, ctx) => {
					const req = pending;
					pending = undefined;
					const fail = "Approval expired or form changed. Reopen manual control and try again.";
					try {
						const item = req?.items.find((x) => x.id === id),
							broker = adapter();
						if (
							!req ||
							!item ||
							!broker?.grant ||
							broker.grantDays !== 30 ||
							days !== 30 ||
							!req.shape ||
							req.ticket !== ticket ||
							!(await eligible(ctx)) ||
							!ready(req)
						)
							return fail;
						if ((await req.tab.signIn(req.loader, req.url)) !== req.shape || !(await eligible(ctx)) || !ready(req))
							return fail;
						return (await broker.grant(ctx, session, {
							days,
							origin: req.origin,
							url: req.url,
							shape: req.shape,
							id,
							revision: item.revision,
						}))
							? "Agent sign-in allowed for 30 days. Give control back to continue."
							: fail;
					} catch {
						return fail;
					}
				},
				fill: async ({ ticket, id }, ctx) => {
					const req = pending;
					pending = undefined;
					const fail = "Login unavailable. Check the page and try again.";
					try {
						const item = req?.items.find((choice) => choice.id === id),
							broker = adapter();
						if (!req || !item || !broker || ticket !== req.ticket || !(await eligible(ctx)) || !ready(req)) return fail;
						const { browser, tab, origin, loader, url } = req;
						browser.filling = true;
						try {
							const ok = await broker.fill(
								ctx,
								{ id, revision: item.revision, origin },
								async (username, password) => {
									if (
										!(await eligible(ctx)) ||
										!browser.taken ||
										browser.active !== tab ||
										browser.generation !== req.generation ||
										tab.url !== url ||
										Date.now() >= req.expires
									)
										return false;
									return tab.fillLogin(loader, url, username, password, () => browser.protectedTabs.add(tab));
								},
								session,
							);
							return ok ? "Filled. Submit manually. Once the signed-in page loads, give control back." : fail;
						} finally {
							browser.filling = false;
						}
					} catch {
						return fail;
					}
				},
			};
		},
		{ admit: admitOwner, untraced: true },
	);
}

/** The worker gets a fixed receipt, never the form, identity, cookies or a proof of authentication. */
export async function submitApproved(
	host: BrowserHost,
	session: string,
	origin: string,
	ctx: Page,
	work: () => Promise<void>,
) {
	const refused = {
		tabs: [],
		problem:
			"Sign-in not submitted or unconfirmed. Check the approved login page, permission or manual control. Do not retry automatically.",
	};
	try {
		const browser = host.find(session),
			broker = adapter(),
			tab = browser?.active;
		if (
			ctx.principal?.kind !== "worker" ||
			ctx.principal.session !== session ||
			!host.logins ||
			!browser ||
			!tab ||
			!broker?.submit ||
			!origin.startsWith("https://") ||
			new URL(tab.url).origin !== origin ||
			browser.state().control !== "free" ||
			tab.loading
		)
			return refused;
		const url = tab.url,
			generation = browser.generation;
		const current = () =>
			host.logins &&
			host.find(session) === browser &&
			browser.active === tab &&
			browser.generation === generation &&
			browser.state().control === "free" &&
			!browser.filling &&
			!tab.loading &&
			tab.url === url &&
			!ctx.abortSignal?.aborted;
		const loader = await tab.documentId();
		if (!loader || !current()) return refused;
		let landing: string | undefined;
		const submitted = await broker.submit(ctx, origin, url, async (shape, user, password, valid) => {
			if (!current()) return false;
			return (
				true ===
				(await tab.signIn(loader, url, {
					shape,
					landed: (destination) => {
						landing = destination;
					},
					user,
					password,
					valid: async () => {
						await work();
						return (await valid()) && current();
					},
				}))
			);
		});
		if (!submitted || !current() || (await tab.documentId()) !== loader || !current()) return refused;
		// Never replay the POST or guess a landing page by reopening the sign-in form.
		if (!landing)
			return {
				tabs: [],
				tab: tab.id,
				problem:
					"Sign-in submitted without a safe same-origin GET destination. Authentication unconfirmed. Do not resubmit.",
			};
		await tab.go(landing);
		await tab.settle();
		return {
			tabs: [],
			tab: tab.id,
			page: "Sign-in submitted. Authentication not verified. Check the current page for access or a human challenge.",
		};
	} catch {
		return refused;
	}
}
