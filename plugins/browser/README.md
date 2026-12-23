# Browser

Preview · [Português](README.pt-BR.md) · [Install](SKILL.md) · Pi Roam 1.10.0

Open **Browser** in Coding's sidebar, mobile drawer or **+** menu in a private owner session. Navigate to a public site. Ask the agent to inspect the current tab instead of opening another one. You see the same session tabs and can point out an element, change viewport or inspect basic network statuses and error categories. Page content is untrusted.

**Take control** before entering sensitive information. This pauses Browser tools, including screenshots, until **Give control back**. It does not cancel requests already sent or stop other tools. Review all tabs and close sensitive pages before resuming. Agents can then see page content and use signed-in accounts. Never put secrets in chat, URLs, selections or attachments. Sharing a conversation can disclose earlier messages.

## Optional Pi Logins 0.2

Off by default. Only after approval and testing, enable `logins` in `forge.browser.json`. Take control on a trusted HTTPS page, select **Fill** for a matching login and confirm the origin. The site can read both values. The plugin supports a single visible username/password pair in a top-level same-origin POST form. Submit manually. Open a fresh tab, then close the protected tab before releasing control. The new tab shares session cookies. No agent credential retrieval. Trust the machine, installed server code and site; this is not isolation against shell access or a malicious server plugin.

## Boundaries

- Local sandboxed Chromium with its runtime libraries is required. Auto-detected or set `executable` in `forge.browser.json`. No Browserless, MCP or separate service. Ephemeral contexts, up to five tabs per session and three sessions. Idle cleanup after roughly ten minutes without a viewer or agent use.
- Owner-only private sessions, local machine access, Work for agents. Public web targets only (HTTP 80, CONNECT 443). The proxy checks DNS answers and pins destinations, not encrypted contents. Not a host firewall. No agent scripts, raw console, recording, uploads or downloads.
- Isolated server and synthetic tests do not validate Chromium, the live UI or real sign-in. Run the smoke test and validate with synthetic data before use.

Based on [Jan Bureš’s browser](https://github.com/jan-bures/pi-roam-plugins/tree/main/browser) (MIT, LICENSE). Private-session checks adapted from [Roland Kákonyi’s browser](https://github.com/rolandkakonyi/pi-roam-browser) (MIT, LICENSE.roland).
