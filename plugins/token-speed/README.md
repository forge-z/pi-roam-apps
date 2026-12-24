# Token Speed

Shows average output tokens per second beside the cost in the Pi Roam composer. The value updates after each model request, not while it streams. Includes initial latency and reported reasoning tokens, not separate tool runtime. A dash means no usable measurement.

[Português](README.pt-BR.md) · [Installation](SKILL.md) · Pi Roam 1.10.0

Web only. No network, storage or extra model calls. Uses the ComposerFooterView replacement slot and reads the built-in figures element's model prop. If that prop disappears, the native footer remains. Do not combine with another replacement of the same slot.

**0.1.1** · The web facet uses the CSS module types supplied by Pi Roam. No change to token accounting.
