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
import type { Tab } from "./tab.ts";

type Page = Ctx<PiRoamPrincipal>;
type Choice = { id: string; revision: string; name: string };
type Adapter = {
	choices(ctx: Page, origin: string): Promise<Choice[]>;
	fill(
		ctx: Page,
		choice: { id: string; revision: string; origin: string },
		apply: (u: string, p: string) => Promise<boolean>,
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
			const none = { ticket: "", items: [] };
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
						};
						if (!ready(req)) return none;
						req.loader = await active.documentId();
						if (!req.loader) return none;
						req.items = await broker.choices(ctx, origin);
						if (!ready(req)) return none;
						pending = req;
						return { ticket: req.ticket, items: req.items.map(({ id, name }) => ({ id, name })) };
					} catch {
						return none;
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
							const ok = await broker.fill(ctx, { id, revision: item.revision, origin }, async (username, password) => {
								if (
									!browser.taken ||
									browser.active !== tab ||
									browser.generation !== req.generation ||
									tab.url !== url ||
									Date.now() >= req.expires
								)
									return false;
								browser.protectedTabs.add(tab);
								return tab.fillLogin(loader, url, username, password);
							});
							return ok
								? "Filled. Submit manually, open a fresh tab and close this login tab before giving control back."
								: fail;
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
