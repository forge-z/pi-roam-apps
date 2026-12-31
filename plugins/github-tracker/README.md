# Pi GitHub Tracker

[Português](README.pt-BR.md) · [Install and verify](SKILL.md) · 0.1.0 · Pi Roam 1.12.0

In an owner-only chat, choose **+ → GitHub Tracker** or **Open GitHub Tracker** in the command menu. No other catalog plugin, GitHub account or token is needed.

1. Enter a **public** `owner/repository` name, not a URL, private name or credential. **Add to chat** saves the name in lowercase without looking it up. Save up to eight names per chat.
2. Click **Refresh** beside one name to check it once. The Pi server sends that name to `api.github.com`, even if it turns out not to be public. No polling, automatic refresh or GitHub writes. Each click uses one anonymous REST request; GitHub's rate limit can be shared by servers using the same IP.
3. Read the **Checked** time. This is a snapshot of up to 20 recently updated **open** pull requests and issues **combined**. A notice marks a partial list. Counts describe only the displayed items. If one type fills the list, the other may not be shown. Only item numbers link out to `github.com` in your browser. Opening a link is separate from Refresh and uses your browser's usual GitHub session.
4. Use **Remove** for one name or **Clear list** and confirm for this chat. Reopen the panel to reload local changes made in another tab. Results do not survive closing the panel.

## Limits and privacy

- One request at a time per Pi. The fixed GitHub issues endpoint also returns PRs. Tracker asks for one extra item to detect truncation. No pagination, redirects or retries. Requests time out after 10 seconds. Responses over 1 MiB, malformed data and errors are not counted as empty lists. Enter the new name yourself after a repository moves.
- The server projects only item number, type, draft flag, update time and plain-text title (up to 140 characters). Public titles are untrusted; they may include personal information. No Markdown, body, comments, author, avatar, embedded page or API-supplied link is rendered. Tracker stores no results, credentials or GitHub account data. It never reads chat content, checks a local Git remote, calls an agent or uses Executor or the GitHub CLI.
- Saved names live in Pi's local server store, keyed by owner and chat. Archiving retains them. Permanent chat removal clears them while the plugin is running. Clear the list before uninstalling if you want it removed. Disabling or sharing does not delete the list. The owner must be the only person with access to both chat and agent.
- In chat or project **Settings → GitHub Tracker access → Disable here**, block new use here and below, including future chats. Restore at the same place via **Disabled here → Enable**. Neither action changes sharing or starts a request. A request already sent cannot be recalled; if access is lost, the result is discarded.
