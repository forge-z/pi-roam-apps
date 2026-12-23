import type { Cdp } from "./pipe.ts";

// redirect:manual keeps the response opaque in JS. Chromium still reports the
// proposed next request on the same network id, even though it does not send it.
// Observe only the approved form submission, never retain headers or POST data.
export class LoginRedirect {
	readonly loader: string;
	readonly action: string;
	#id?: string;
	#ambiguous = false;
	#destination?: string;
	constructor(loader: string, action: string) {
		this.loader = loader;
		this.action = action;
	}
	observe(event: Cdp) {
		if (event.loaderId !== this.loader || event.type !== "Fetch" || this.#ambiguous) return;
		const { request, requestId, redirectResponse } = event;
		if (!redirectResponse && request.method === "POST" && request.url === this.action) {
			if (this.#id) this.#ambiguous = true;
			this.#id = requestId;
			return;
		}
		if (!this.#id || this.#id !== requestId) return;
		if (
			this.#destination ||
			redirectResponse?.url !== this.action ||
			![301, 302, 303].includes(redirectResponse.status) ||
			request.method !== "GET"
		) {
			this.#ambiguous = true;
			return;
		}
		const url = URL.parse(request.url);
		if (
			!url ||
			url.protocol !== "https:" ||
			url.origin !== new URL(this.action).origin ||
			url.username ||
			url.password ||
			url.href !== url.origin + url.pathname ||
			url.href.length > 2048 ||
			url.href === this.action
		)
			return;
		this.#destination = url.href;
	}
	destination(user: string, password: string) {
		if (this.#ambiguous || !this.#destination) return;
		try {
			const path = decodeURIComponent(new URL(this.#destination).pathname);
			if (!/^[a-z0-9._~/-]+$/i.test(path) || path.includes(user) || path.includes(password)) return;
			return this.#destination;
		} catch {
			return;
		}
	}
}
