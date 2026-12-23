# Logins

Manage website logins from the Coding sidebar or mobile drawer. Each Pi owner has a separate list. No agent tools, network requests to websites or changes to the native Vault screen.

An optional server adapter supports [Pi Browser](../browser/) with explicit owner confirmation. Browser autofill defaults off. The selected website can read both values. Only install trusted server plugins.

[Português](README.pt-BR.md) · [Installation](SKILL.md) · Pi Roam 1.10.0

- **New login**: enter a recognizable name, HTTPS URL, username and password directly in the panel. Use a secure connection. Do not enter credentials in chat. Name and URL are searchable local metadata, **not encrypted by Vault**. Avoid confidential paths. Query strings, fragments and embedded credentials are refused.
- **Edit**: leave both credentials empty to rename, or enter both to replace them. Changing the URL requires replacement. **Delete** removes the saved login after confirmation. Refresh to see edits from another tab. A stale edit cannot overwrite a newer record.
- The owner-only server endpoint disables method tracing. Only the native Secrets service receives the username/password payload for storage, bound to the fixed Logins item. The UI cannot read back credentials. This is not a replacement for your recovery copy. Server operators and installed server code must be trusted.
- Confirm that the Pi data directory and its separate file-vault key persist across container replacements. Follow Pi's native Vault recovery guidance; a backup alone does not include the key. Removing the plugin is not a wipe. Delete entries first if retiring it.
