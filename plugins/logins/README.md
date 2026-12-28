# Logins

Manage website logins from the Coding sidebar or mobile drawer. Each Pi owner has a separate list. No agent tools, network requests to websites or changes to the native Vault screen.

An optional server adapter supports [Pi Browser](../browser/) with explicit owner confirmation. Browser autofill defaults off. The selected website can read both values. Only install trusted server plugins.

[Português](README.pt-BR.md) · [Installation](SKILL.md) · Pi Roam 1.12.0

- **New login**: enter a recognizable name, HTTPS URL, username and password directly in the panel. Use a secure connection. Do not enter credentials in chat. Name and URL are searchable local metadata, **not encrypted by Vault**. Avoid confidential paths. Query strings, fragments and embedded credentials are refused.
- **+ Add website**: store up to ten HTTPS addresses with one login. Include `www` and other subdomains explicitly. Matching uses the exact origin (scheme, host and port), not the path. Adding a new origin requires both credentials. Remove an additional address without retyping them. Edits revoke all prior agent grants; approve each origin separately.
- **Edit**: leave both credentials empty to rename, or enter both to replace them. Changing the primary URL requires replacement. **Delete** removes the saved login after confirmation. Refresh to see edits from another tab. A stale edit cannot overwrite a newer record.
- The owner-only server endpoint disables method tracing. Only the native Secrets service receives the username/password payload for storage, bound to the fixed Logins item. The UI cannot read back credentials. This is not a replacement for your recovery copy. Server operators and installed server code must be trusted.
- Confirm that the Pi data directory and its separate file-vault key persist across container replacements. Follow Pi's native Vault recovery guidance; a backup alone does not include the key. Removing the plugin is not a wipe. Delete entries first if retiring it.

## Optional delegated access

With Pi Browser 0.4.3, the owner can separately authorize one login per HTTPS origin and private session for 30 days. This allows all agents in that session to sign in without another prompt, including through Telegram. The server stores the approved page, form destination and field names as metadata, not the password. The site receives the credentials; the agent receives a submission receipt, not the credentials. Agents can see and use the signed-in account. Use **Take control → Revoke agent access** in Browser or edit/delete the saved login to stop future submissions. Sign out of the site to end active sessions.

30 days requires Browser 0.4.3 and Logins 0.5 or later. Existing grants retain their original expiry. Revoke and approve again to renew.

**0.5.1** · Manual fill checks the saved revision and website again after reading the secret. If the login changed, refresh the choices and review the site before confirming.

**0.5.3** · Refreshing the login list or changing an entry retries cleanup of credentials. The server journals opaque handles, not secret values. An index change can succeed before Vault removal finishes. After an interruption, check the current state before retrying. Cleanup skips linked handles and cannot recover unrecorded orphans, including a crash between Vault creation and journaling.

**0.5.5 · Local exclusion.** In a chat, bot session or project, choose **Settings → Logins access → Disable here**. This blocks use here and below, not elsewhere. Restore at the same place under **Disabled here → Enable**. Use Browser 0.5.6+ for session-aware manual fill. This blocks manual fill and automatic sign-in, not the global owner vault. Existing site grants keep their expiry and may work again after restoration. Revoke them separately. It does not sign out of sites.
