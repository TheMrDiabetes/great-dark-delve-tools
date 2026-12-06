# Contributing

Great Dark Delve Tools is MIT licensed. Copyright 2026 Andrew Wilson.

Issues and pull requests are welcome. Please:

- Describe what you expected and what happened.
- For a bug, include your Foundry version, your `coriolis-tgd` version, and this module's version. The bug report template asks for those.
- Keep new interface text in `lang/en.json`. Do not hard-code sentences in scripts or templates.
- Run `npm test` before opening a pull request.

## Boundaries

This module is not affiliated with Free League. Do not add rules text, tables, art, or other book content.

Do not copy source files from [hodpub/coriolis-tgd](https://github.com/hodpub/coriolis-tgd). That system is GPL-3. Read it to learn the document fields, then talk to it through Foundry documents, hooks, and the API it publishes on `globalThis.coriolistgd`. If a feature only works by pasting system code into this repo, leave it out and explain that in the pull request.

Character building, XP, debriefs, crew-point spending, faction standing, artifact generation, lighting, and Year Zero combat belong in other packages, not here.
