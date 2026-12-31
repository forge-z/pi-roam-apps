# Pi Clean UI

A web theme for Pi Roam 1.12.0, inspired by [Maui](https://github.com/tanishqkancharla/pi-roam-maui). Orange `#FF8800` in light mode, purple `#6F5F96` in dark mode. A deeper orange and a lighter lavender keep small labels readable. Pi chooses the color scheme and text size. No extra fonts, services or accounts.

English · [Português](README.pt-BR.md) · 0.1.0

- **Your preferences → Preferences → Appearance:** keep System or choose Light or Dark.
- **Chat & project defaults → Pi Clean UI · appearance:** choose Clean (default) or Native for all chats, a project or the current chat. Inherit clears one exception. This is your own page preference, not a change to any bot. The most specific choice on the current page path wins. Split panes share the page's appearance.
- **Settings → Clean UI access → Disable here:** restore the native look in a chat or project, including its descendants. Undo under **Disabled here → Enable**. A personal preference cannot override a disabled entry.

The plugin styles the sidebar, tabs, conversation and composer. It keeps the original controls, attachments, message order and keyboard handling. No transcript reads or tool permissions. Pi stores personal appearance choices and workspace IDs for exceptions (up to 256). Forced colors and browsers without CSS `light-dark()` keep native styling. Avoid stacking themes; Pi updates may change the visual selectors.

Review and install only `plugins/clean-ui/` as described in [SKILL.md](SKILL.md). To return to Pi's default appearance everywhere, disable the plugin in Settings → Plugins. This does not remove other plugins or change their preferences.
