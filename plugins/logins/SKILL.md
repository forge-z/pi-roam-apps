---
name: install-forge-logins
description: Install the owner-only website login panel using Pi Secrets.
---

# Install Pi Logins

1. Check Pi Roam 1.12.0 and `pi.secrets`. Confirm persistent storage for both server data and the separate file-vault key with the operator. Never inspect, log or request a real key or credential.
2. Review only `plugins/logins` at a trusted revision. With the matching Pi Roam package available, run `node --test *.test.mjs` there (synthetic isolated server). Stop on failure.
3. With permission install that folder only. Confirm `forge.logins` loaded. Ask before restarting. The fixed Logins item is created automatically, no agent tool or manual panel creation needed.
4. Ask the owner to open Coding → Logins over HTTPS. Test with a synthetic entry only: add an extra HTTPS origin, check search and removal, then delete the entry. Never assume subdomains share permission. Verify no credential readback. Report live checks separately from automated tests. Name and URL are non-secret metadata. No agent readback. The optional Pi Browser adapter is server-only; leave Browser autofill disabled unless separately authorized and validated.
5. Pi Browser 0.4.3 supports separate 30-day grants per private session and site. Never grant access on behalf of an owner. Explain account access, revocation, and the need to sign out separately.

30 days requires Browser 0.4.3 and Logins 0.5 or later. Existing grants retain their original expiry. Revoke and approve again to renew.

0.5.3 verification: run the plugin tests, TypeScript check and `pi-roam plugin check . --json` here. Manual fill checks the saved revision and website again after reading the secret. If the login changed, refresh the choices and review the site before confirming.

Refreshing the login list or changing an entry retries cleanup of credentials. Use synthetic fixtures to check interrupted writes and concurrent changes. Confirm index state separately from Vault removal. Never sweep the Vault or promise recovery of unjournaled handles.

**0.5.5 · Local exclusion.** In a chat, bot session or project, choose **Settings → Logins access → Disable here**. This blocks use here and below, not elsewhere. Restore at the same place under **Disabled here → Enable**. Use Browser 0.5.6+ for session-aware manual fill. This blocks manual fill and automatic sign-in, not the global owner vault. Existing site grants keep their expiry and may work again after restoration. Revoke them separately. It does not sign out of sites. Never change access for testing. Run the synthetic regression from the repository root: `node --test plugins/logins/server.test.mjs`.
