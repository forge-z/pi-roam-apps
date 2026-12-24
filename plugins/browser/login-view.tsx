import { Button } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState, useRef } from "react";
import { Login } from "./own.ts";
import styles from "./browser-pane.module.css";
const read = [] as const;
export function LoginView({ session, tab, origin }: { session: SessionId; tab: string; origin: string }) {
	const hold = useHeld(Login, { session }, read);
	const service = hold.kind === "ready" ? hold.held.plain : undefined;
	const { run, overlap } = useAction(service);
	const request = useRef(overlap);
	request.current = overlap;
	const [banner, show] = useState("");
	const [refresh, retry] = useState(0);
	const [busy, wait] = useState(false);
	const pending = useRef(false);
	const expires = useRef(0);
	const [choices, set] = useState<{
		ticket: string;
		action: string;
		allowed: boolean;
		items: readonly { name: string; id: string }[];
	}>();
	useEffect(() => {
		let active = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		set(undefined);
		if (!service) return;
		const until = Date.now() + 40_000;
		expires.current = until;
		const expire = () => {
			if (!active || pending.current || expires.current !== until) return;
			set(undefined);
			show("Login options expired.");
		};
		void request.current((ctx) => service.options({ tab, origin }, ctx)).then((r) => {
			if (!active) return;
			if (r.kind !== "done" || (!r.value.items.length && !r.value.allowed)) {
				show(refresh ? "No matching login available." : "");
				return;
			}
			if (Date.now() >= until) return expire();
			set(r.value);
			show("");
			if (r.value.items.length) timer = setTimeout(expire, until - Date.now());
		}).catch(() => { if (active && refresh) show("Login unavailable."); });
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [service, origin, tab, refresh]);
	if (!service || (!choices && !banner)) return null;
	const renew = () => {
		if (pending.current) return;
		set(undefined);
		show("");
		retry((n) => n + 1);
	};
	if (!choices) return (
		<div className={styles.logins}>
			<small role="status">{banner}</small>
			{!busy ? <Button density="compact" hierarchy="secondary" onClick={renew}>Refresh logins</Button> : null}
		</div>
	);
	const execute = async (op: "grant" | "revoke" | "fill", id = "") => {
		if (pending.current) return;
		const message =
			op === "revoke"
				? `Stop future agent sign-ins on ${origin}? Existing website sessions will remain signed in.`
				: op === "grant"
					? `Allow agents in this private session to sign in for 30 days without further prompts? They can use your account and see signed-in content.\nSite: ${origin}\nSubmit to: ${choices.action}\nOnly approve a trusted sign-in form.`
					: `Fill the saved username and password on ${origin}? This site can read both. Nothing will be submitted automatically.`;
		if (!confirm(message)) return;
		if (op !== "revoke" && Date.now() >= expires.current) {
			set(undefined);
			show("Login options expired.");
			return;
		}
		pending.current = true;
		expires.current = 0;
		wait(true);
		set(undefined);
		show("Working…");
		try {
			const r = await run((ctx) =>
				op === "revoke"
					? service.revoke({ origin }, ctx)
					: op === "grant"
						? service.grant({ ticket: choices.ticket, id, days: 30 }, ctx)
						: service.fill({ ticket: choices.ticket, id }, ctx),
			);
			show(r.kind === "done" ? r.value : "Login unavailable.");
		} catch {
			show("Check the page before trying again.");
		} finally {
			pending.current = false;
			wait(false);
		}
	};
	return (
		<div className={styles.logins}>
			<strong>Logins · {origin}</strong>
			<Button density="compact" hierarchy="tertiary" onClick={renew}>Refresh logins</Button>
			{choices.allowed ? (
				<Button density="compact" hierarchy="secondary" onClick={() => execute("revoke")}>
					Revoke agent access
				</Button>
			) : null}
			{choices.items.map(({ name, id }) => (
				<span key={id}>
					<Button density="compact" hierarchy="secondary" onClick={() => execute("fill", id)}>
						Fill {name}
					</Button>
					{choices.action && !choices.allowed ? (
						<Button density="compact" hierarchy="secondary" onClick={() => execute("grant", id)}>
							Allow agent · {name}
						</Button>
					) : null}
				</span>
			))}
		</div>
	);
}
