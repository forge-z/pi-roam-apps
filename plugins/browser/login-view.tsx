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
	const [choices, set] = useState<{
		ticket: string;
		action: string;
		allowed: boolean;
		items: readonly { name: string; id: string }[];
	}>();
	useEffect(() => {
		let active = true;
		if (service)
			void request
				.current((ctx) => service.options({ tab, origin }, ctx))
				.then((r) => {
					if (active && r.kind === "done") set(r.value);
				});
		return () => {
			active = false;
		};
	}, [service, origin, tab]);
	if (!service || !choices || (!choices.items.length && !choices.allowed))
		return banner ? <small role="status">{banner}</small> : null;
	const execute = async (op: "grant" | "revoke" | "fill", id = "") => {
		const message =
			op === "revoke"
				? `Stop future agent sign-ins on ${origin}? Existing website sessions will remain signed in.`
				: op === "grant"
					? `Allow agents in this private session to sign in for 30 days without further prompts? They can use your account and see signed-in content.\nSite: ${origin}\nSubmit to: ${choices.action}\nOnly approve a trusted sign-in form.`
					: `Fill the saved username and password on ${origin}? This site can read both. Nothing will be submitted automatically.`;
		if (!confirm(message)) return;
		set(undefined);
		show("Working…");
		const r = await run((ctx) =>
			op === "revoke"
				? service.revoke({ origin }, ctx)
				: op === "grant"
					? service.grant({ ticket: choices.ticket, id, days: 30 }, ctx)
					: service.fill({ ticket: choices.ticket, id }, ctx),
		);
		show(r.kind === "done" ? r.value : "Login unavailable.");
	};
	return (
		<div className={styles.logins}>
			Logins · {origin}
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
