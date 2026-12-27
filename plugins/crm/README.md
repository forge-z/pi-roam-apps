# Pi CRM

A manual sales board for the owner of a Pi Roam 1.12.0 installation. Open **CRM** in a private Coding session (under **Tools** with other participating plugins), or use **Open CRM**. Each session starts empty and has its own records.

## Working with the board

1. Create a company, then a contact or deal. A deal belongs to a company and can reference one of its contacts. Search by name, company, contact details or next action.
2. Scroll across **Pipeline** and open a card. Select **Lead**, **Qualified**, **Proposal**, **Won** or **Lost**, add a note and save. The latest 40 events per record show edits, stage changes and notes, not complete snapshots. Reassign dependent records before deleting a company or contact. Confirmed deletion includes the record’s history; there is no undo.
3. Set a next action and optional date. **Follow-ups** lists open actions in date order, undated last. Clear an action when done or before closing a deal. Nothing sends a message, schedules a reminder or calls an agent.
4. Totals cover the entire board, not the search results. Use one currency and a decimal point (up to two decimals). Open value sums open deals, blanks count as zero. Won / closed compares wins to wins plus losses. Due counts dated open actions through today in the browser’s local calendar. Reload to refresh after a date change or edits in another tab.

## Contacts CSV

Paste comma-separated text in **CSV**, select **Review CSV**, inspect every proposed addition, then confirm. Use this header and one physical line per contact. Company and name are required. Quote commas and double embedded quotes.

```csv
company,name,email,phone
Sample,Example,person@example.invalid,
```

At most 100 contacts and 64 KiB per import. Company names match after case, Unicode and whitespace normalization; unknown companies are created. Duplicate contact names within a company, email addresses or phone digits stop the entire import. No silent updates or merges. Deal names must also be unique within a company.

**Download contacts CSV** writes all contacts with company names to a plaintext file on your device. It excludes history, deals and companies without contacts. It is not a backup. Formula-like fields receive a leading apostrophe, which can change values on reimport (a phone’s escaped `+` is restored). Open as text, not executable formulas. Protect or remove downloads separately.

## Access and limits

Owner only. The server checks session and agent sharing on each request. No worker tools, external services, notifications or background sync. The native local table is keyed by session and owner; no additional encryption is applied. Data already displayed in an owner’s tab is not remotely erased. Close the pane before changing access. Archiving retains data. Session and person removal hooks clear their rows while the plugin is running; removals while disabled may leave data behind. Disabling is not erasure.

Limit: 500 records total and 512 KiB per board. Saves and imports check the board revision within a transaction. On conflict copy any unsaved input, reload and review before trying again. After a connection error, reload to verify whether a change committed.

See [installation and isolated checks](SKILL.md). The session shortcut and access checks adapt MIT-licensed work; see [LICENSE.jan](LICENSE.jan) and [LICENSE.roland](LICENSE.roland).

Pi CRM 0.1.2 · [Português](README.pt-BR.md)

**0.1.1 · Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. Choose the initial tab. Each pipeline still belongs to one private session; no contacts move with the preference.

**0.1.2 · Local exclusion.** In a chat, bot session or project, choose **Settings → CRM access → Disable here**. This blocks use here and below, not elsewhere. Restore at the same place under **Disabled here → Enable**. Stored data is unchanged.
