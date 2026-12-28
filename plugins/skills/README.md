# Pi Skills

[Português](README.pt-BR.md) · [Install and verify](SKILL.md) · 0.1.6 · Pi Roam 1.12.0

Open **Skills** in an owner-only session (under **Tools** when grouped), or use **Open Skills**. This is the owner's private **draft library** across private sessions on this Pi, not a list of installed skills. For installed skills use Pi's native Skills settings or `@` in the composer. The public 1.12.0 prompt contract exposes switches, not the native discovery list. This plugin does not scan folders or chats, change instructions, install skills, call models, expose agent tools or sync externally.

1. Search by name, description or trigger. Choose **New draft** or enter separate example requests in **Find a repeated workflow**, e.g. “Review batch A” and “Review batch B”. A phrase of 2–5 words shared by distinct examples can seed a draft; you write the steps. Nothing is saved automatically. Examples stay in the pane; the chosen phrase becomes editable draft text.
2. Give the draft a unique lowercase slug, a one-line description, test phrases and steps. Similar steps, descriptions and shared triggers are flagged among current drafts. **Test triggers** compares positive and negative examples and shows other matches. Each trigger matches contiguous words, ignoring case, accents and punctuation. This heuristic is not model evaluation or a native activation rule. Tests are temporary.
3. **Save draft** keeps up to 30 drafts and the latest 20 versions each. **History** compares the saved version to a candidate (`−` removed, `+` added). Restore appends a revision, evicting the oldest at the limit. Save edits first. Stale writes are refused; copy unsaved edits before reloading. Closing the pane can lose edits.
4. Review the displayed saved revision before downloading `skill-review.txt`. The plain text contains quoted metadata, `disable-model-invocation: true` and steps, not triggers or history. Treat it as untrusted; never run or install without independent review. No server export path.

Local plaintext SQLite in the plugin's private directory. Keep secrets and personal data out. Access is checked on every server request; close the pane before sharing, since already displayed copies cannot be recalled. **Remove draft** deletes all its versions, not downloads or backups. Session deletion does not clear this library. UI and access checks adapted from Pi Browser (MIT notices included).

**0.1.1 · Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. List drafts by most recent change or name. This does not copy, install or execute drafts.

**0.1.6 · Local exclusion.** In a chat, bot session or project, choose **Settings → Skills access → Disable here**. This blocks use here and below, not elsewhere. Restore at the same place under **Disabled here → Enable**. Stored data is unchanged.
