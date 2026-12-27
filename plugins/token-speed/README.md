# Token Speed

Shows average output tokens per second beside the cost in the Pi Roam composer. The value updates after each model request, not while it streams. Includes initial latency and reported reasoning tokens, not separate tool runtime. A dash means no usable measurement.

[Português](README.pt-BR.md) · [Installation](SKILL.md) · Pi Roam 1.12.0

Web display only. The server registers a personal display choice. No measurements are stored and no extra model calls are made. Uses the ComposerFooterView replacement slot and reads the built-in figures element's model prop. If that prop disappears, the native footer remains. Do not combine with another replacement of the same slot.

**0.1.2** · The web facet uses the CSS module types supplied by Pi Roam. No change to token accounting.

**0.1.3 · Personal defaults.** In **Your preferences → Preferences → Chat & project defaults**, expand the option. Set **All chats** or a project or chat on the current page’s path. **Inherit** removes just that exception. Show or hide tok/s next to the cost. Hiding it keeps the native footer. No request data is saved in preferences.

**0.1.5 · Disable here.** In a project or chat, use **Settings → Token Speed access → Disable here**. Restore with **Disabled here → Enable** at the same place. The native footer stays, without a speed subscription.
