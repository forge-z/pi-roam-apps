# Working on Pi Roam Apps

- Keep each plugin self-contained in `plugins/<slug>/`. Install from the plugin directory only.
- Keep both catalog languages, plugin docs, installation skill and supported Pi Roam version in sync.
- Use synthetic fixtures. Never commit user notes, tokens, transcripts, machine paths or local data.
- Run the changed plugin's tests against its declared Pi Roam version. Report live installation separately from tests. Ask before installing, restarting Pi or widening access.
