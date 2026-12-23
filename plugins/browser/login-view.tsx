import { Button } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { Login } from "./own.ts";
import styles from "./browser-pane.module.css";

const read = [] as const;
export function LoginView({ session, tab, origin }: { session: SessionId; tab: string; origin: string }) {
	const hold = useHeld(Login, { session }, read);
	const service = hold.kind === "ready" ? hold.held.plain : undefined;
	const { run, overlap } = useAction(service);
	const [banner, show] = useState("");
	const [choices, set] = useState<{ ticket: string; items: readonly { name: string; id: string }[] }>();
	useEffect(() => {
		let active = true;
		if (service)
			void overlap((ctx) => service.options({ tab, origin }, ctx)).then((r) => {
				if (active && r.kind === "done") set(r.value);
			});
		return () => {
			active = false;
		};
	}, [service, overlap, origin, tab]);
	if (!service || !choices?.items.length) return banner ? <small role="status">{banner}</small> : null;
	return (
		<div className={styles.logins}>
			Logins · {origin}
			{choices.items.map(({ name, id }) => (
				<Button
					key={id}
					density="compact"
					hierarchy="secondary"
					onClick={async () => {
						if (
							!confirm(
								`Fill the saved username and password on ${origin}? This site can read both. Review the page first. Nothing will be submitted automatically.`,
							)
						)
							return;
						set(undefined);
						show("Filling…");
						const r = await run((ctx) => service.fill({ ticket: choices.ticket, id }, ctx));
						show(r.kind === "done" ? r.value : "Login unavailable.");
					}}
				>
					Fill {name}
				</Button>
			))}
		</div>
	);
}
