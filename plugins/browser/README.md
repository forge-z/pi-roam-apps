# Browser

Preview · [Português](README.pt-BR.md) · [Install](SKILL.md) · Pi Roam 1.12.0

Open **Browser** in Coding's sidebar, mobile drawer or **+** menu in a private owner session. Navigate to a public site. Ask the agent to inspect the current tab instead of opening another one. You see the same session tabs and can point out an element, change viewport or inspect basic network statuses and error categories. Page content is untrusted.

**Take control** before entering sensitive information. This pauses Browser tools, including screenshots, until **Give control back**. It does not cancel requests already sent or stop other tools. Review all tabs and close sensitive pages before resuming. Agents can then see page content and use signed-in accounts. Never put secrets in chat, URLs, selections or attachments. Sharing a conversation can disclose earlier messages.

After an explicit **Give control back**, Pi Browser posts a short notice to this private session’s main chat. This can start an agent turn (or queue a follow-up) without another message from you. The notice includes no page or account details and does not confirm a login or authorize a retry. No separate Telegram alert is sent.

## Agent tools · 0.5.10

Install once in **Global**. Existing and new chats and projects inherit Browser tools unless **Inherit things** is off. To turn it off for one chat (including a bot’s session) or project and its inheriting chats, open that place’s **Settings → Agent tools → Browser tools** and choose **Disable here** on the inherited entry. Choose **Enable** there to restore it. Other places are unchanged. This disconnects the pane and stops new Browser actions, including login. It does not give control back, sign you out or revoke login grants. Temporary tabs still expire when idle. To limit agents only, use **Override here** and change individual switches; your pane stays available.

## Chromium setup

Browser uses the `executable` set in `forge.browser.json` or detects Chromium automatically. With permission, run `node check.mjs` as the Pi user, or `node check.mjs <path>` with the configured path to check that exact binary. `node check-login.mjs` always uses auto-detection, so a passing result may refer to a different Chromium.

If Browser cannot find Chromium on non-root Linux x64, the owner can choose **Install Chromium** in the empty pane. Confirm to download the pinned Playwright build (Chrome for Testing and FFmpeg, several hundred MB) into a dedicated user cache on the server. The plugin then checks a blank tab with sandboxing enabled. Reopening the pane shows progress. **Check again** retries a failed launch without repeating the download.

No automatic browser download on plugin installation. No root commands, system packages or container changes. On Debian 13 x64, **Check Chromium** can offer **Install libraries** for a managed browser. A separate confirmation downloads verified packages from Debian and Debian Security using APT, then unpacks them into the browser cache without running package scripts. Allow several hundred MB of free space. Requires the Debian archive keyring, APT and dpkg-deb. These private libraries are not updated by system upgrades; rebuild the managed cache when updating the base image or applying security fixes. Other hosts or sandbox restrictions require operator action. Persist the server user's cache to reuse downloads across container replacements. The installer runs outside the browsing proxy and uses Playwright distribution endpoints. The plugin drives Chromium directly, not via a Playwright service. Keep the plugin updated for browser security fixes.

## Optional Pi Logins 0.5

Off by default. Only after approval and testing, enable `logins` in `forge.browser.json`. Take control on a trusted HTTPS page, select **Fill** for a matching login and confirm the origin. The site can read both values. The plugin supports a single visible username/password pair in a top-level same-origin POST form. Submit manually. Use **Give control back** on a new fully loaded same-origin GET page without password or OTP fields. This clears tab navigation history before release. Otherwise the tab stays protected until safe navigation or closure. No agent credential retrieval. Trust the machine, installed server code and site; this is not isolation against shell access or a malicious server plugin.

### Optional agent sign-in (Logins 0.5)

On the trusted sign-in page in the **same private session** you use from Telegram, choose **Take control → Allow agent · [login]**. Review the destination, confirm, then **Give control back**. This is separate from manual Fill. For 30 days, **all agents in that session** can use the selected account on this exact HTTPS page and form without further approval, including when the request arrives over Telegram. Only enable it for trusted agents and a secure pairing. No login is delegated just by saving it or enabling Logins.

**Allow agent** can be missing even when **Fill** is available. It requires a simple same-origin POST form with an explicit, nonempty `action`. Neither the sign-in page URL nor the form destination may contain a query string or fragment.

Ask the agent to open that sign-in page and use `login` with the exact HTTPS origin. One attempt per minute per session and origin while the adapter is running. The isolated request uses the site's cookies, never writes credentials into form fields and never replays the POST. Only a matching 301, 302 or 303 with a simple same-origin destination can open a fresh GET. Otherwise the agent stops without reopening the login page. Submission does not confirm success. JavaScript-only flows, CAPTCHA, MFA and other challenges may need manual takeover. Agents can see signed-in content and act on the account. A site can display identity information. **Take control → Revoke agent access** on the origin or edit/delete the login to invalidate the grant. Sign out separately to end existing sessions.

## Boundaries

- Local sandboxed Chromium with its runtime libraries is required. No Browserless, MCP or separate service.
- Up to three temporary browser sessions with up to five tabs each. Only sessions with no viewer, agent action or login fill in progress qualify for idle cleanup. They normally close after about ten minutes of inactivity. Opening a fourth session may close the least recently used eligible session if it has been idle for more than two minutes.
- Owner-only private sessions, local machine access, Work for agents. Public web targets only (HTTP 80, CONNECT 443). The proxy checks DNS answers and pins destinations, not encrypted contents. Not a host firewall. No agent scripts, raw console, recording, uploads or downloads.
- Isolated server and synthetic tests do not validate Chromium, the live UI or real sign-in. Run the smoke test and validate with synthetic data before use.

Based on [Jan Bureš’s browser](https://github.com/jan-bures/pi-roam-plugins/tree/main/browser) (MIT, LICENSE). Private-session checks adapted from [Roland Kákonyi’s browser](https://github.com/rolandkakonyi/pi-roam-browser) (MIT, LICENSE.roland).

30 days requires Browser 0.4.3 and Logins 0.5 or later. Existing grants retain their original expiry. Revoke and approve again to renew.

## Mobile controls · 0.5

On narrow screens choose **Phone**, **Tablet** or **Desktop** to change the shared page size. **+ / −** magnifies only your view up to 3×. Zooming in starts local pan mode: drag to move the image without clicking the remote page. Tap **Interact** to click or scroll the site, **Pan** to move the image again, or the zoom number to fit. The keyboard and picker also leave pan mode. Changing tabs, address or viewport resets magnification. Pan is not a privacy lock: **Take control** before entering sensitive information.

With the optional Logins connection and manual control on a matching HTTPS page, **Refresh logins** requests fresh choices without reloading the page. Short-lived fill and grant choices expire in the panel after about 40 seconds. Refresh never fills, submits, renews a grant or retries a login. Verify the site and form before confirming a separate action. Changing tabs clears an unfinished address draft.

**0.5.1** · If the requested element is not visible, a screenshot fails instead of capturing the whole page. A change of manual control invalidates pending captures.

**0.5.2** · Closing the pane during a protected handback keeps manual control. The chat notice has up to 30 seconds for access checks and delivery. If delivery is uncertain, check the chat first: Browser does not resend it. Concurrent tabs are matched by target ID, and idle cleanup rechecks activity and viewers before closing.

**0.5.5** · In the session sidebar or phone drawer, expand **Tools** below Search when two or more compatible shortcuts are installed. A single shortcut stays directly accessible. The group starts collapsed and remembers only its open/closed state in this browser when storage is available.

**0.5.5** · Snapshots include lines that fit exactly at the size limit.

With Logins 0.5.4+, **Settings → Logins access → Disable here** blocks filling and automatic sign-in without disabling Browser. Revoke existing grants separately before disabling if needed.
