# Optional mobile sign-in · Turnstile 0.1.3

[Português](README.pt-BR.md) · [Installation review](SKILL.md)

For a Pi Roam 1.12.0 web app on the Home Screen, let the person sign in **inside the app** instead of opening a one-time link in another browser. This kit stages [Rui Carmo's experimental provider](https://github.com/rcarmo/pi-roam-plugins/tree/930834bce721ac713ee79bb7e05fb077142276cf/plugins/turnstile) without forking authentication or installing its catalogue. It does not transfer a Safari session or fix cleared device storage.

## Reproduce in isolation

Use a trusted checkout of this kit, Node 26.15.1, Git and a disposable development directory with the matching Pi Roam SDK available to Node (including the kit and output folder). Use a clean local clone of `https://github.com/rcarmo/pi-roam-plugins.git` with the pinned revision above. From this directory:

```sh
node prepare.mjs /path/to/upstream /new/staging/turnstile
cd /new/staging/turnstile
npm ci --offline --legacy-peer-deps --ignore-scripts --no-audit --no-fund
node --test test/*.test.ts
tsc --noEmit
pi-roam plugin check . --json
```

The output must not exist and must be **outside any active plugin root**. Preparation reads committed files, not working-tree edits. It checks the commit's plugin tree, retains the MIT license, provider ID and default-off manifest, and omits development dependencies and unrelated browser harnesses. The runtime lock contains the 35 dependencies (including transitive copies) and SHA-512 digests selected from that revision's [bun.lock](https://github.com/rcarmo/pi-roam-plugins/blob/930834bce721ac713ee79bb7e05fb077142276cf/bun.lock). Use an approved, prefilled npm cache; a missing package stops offline installation. The host supplies Pi Roam. The checker may flag its absence from the staged devDependencies.

Back here, run `node smoke.mjs /new/staging/turnstile`. It checks the default-off and explicitly loaded states on disposable Pi servers with a synthetic address, not a live TLS certificate, passkey or iPhone. It never authenticates. Never pass an installed data folder to this test.

## Human-only rollout

- Read the staged `SECURITY.md` and `README.md`, but skip the upstream whole-catalog installation instructions. Back up Pi data and vault material separately and verify independent terminal recovery. Never reuse a provider under a different ID or combine two copies. Do not install this kit or the upstream root. Only after approval install the staged folder and separately enable `rcarmo.turnstile` in Plugins.
- Use the exact registered direct HTTPS hostname and port with a trusted certificate, not Radius or an IP address for passkeys. Keep a native owner session open. Use a fresh **native owner** sign-in (less than five minutes old) to set up **Your preferences → Turnstile → Add passkey**. Authenticator codes are a separate optional alternative. Never share credentials or enrolment material with the agent.
- Add the ordinary Pi address to the Home Screen with **Open as Web App** on. Open the icon → **Sign in with Turnstile → Use a passkey**. Confirm the account, close the app, reopen from the same icon and check that it stays signed in. Verify native recovery before relying on this method.
- To retire it, use **Pause and end local sign-ins** with fresh native owner authority, finish revocation, then disable the plugin. Disabling alone does not end sessions. Never discard keys or downgrade a migrated store.
