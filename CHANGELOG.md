# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0-beta.3] - Unreleased

### Fixed

- Blight armor now opens through the armor item's `automate` method (the same call the character sheet uses). If that automation is missing, the published `cgdRollDialog` is opened instead. A failure is written to the browser console with `console.warn`.
- The GM no longer gets a Yes/No dialog and a chat card for the same roll. Players who are online get one dialog. Everyone uses the Roll blight armor button on the whispered card, and the GM can press it for any explorer.
- Retreat chat cards say the crew is back on earlier ground.
- Zone explored, reveal, and blight-reveal toggles are buttons driven by the saved delve, so a form refresh cannot tick zones the crew has not entered.
- Section headings use a single collapse marker.

### Added

- The supply chat card has a spend button for each explorer. Owners can use their own. The GM can spend for someone who is away, from that card or from a row in the group supply section.

## [0.1.0-beta.2] - 2026-12-06

### Fixed

- The GM panel and the player window stay within the browser window, scroll, and their sections collapse.
- Every advance or retreat posts a chat card. If the blight just crossed is 0 or was left blank, the card says so.
- When blight is above 0, each affected player and the GM also get a whispered chat card with a Roll blight armor button, plus the dialog.

### Added

- `game.modules.get("great-dark-delve-tools").api` with `startDelve`, `advance`, `retreat`, `requestSupply`, and `getState` for console smoke tests.
- Supply spends are checked against the live item's data-model fields and written to `system.quantity` on the automatic Supply equipment item, which is what the sheet's supply dots update.

## [0.1.0-beta.1] - 2026-12-06

### Added

- GM delve panel for starting and loading several delves, with a name, a class label, and a depth you choose.
- A crew marker that advances or retreats and marks the ground it enters as explored.
- Per-zone blight, explored, and reveal flags. Players only receive zones and blight the GM has revealed or the crew has explored.
- Live crew supply, read from the official crew sheet.
- A group supply request: each player is prompted over the socket, official Supply items are reduced as they claim, and a shortfall is kept when someone cannot cover their offer.
- Blight-armor prompts after a move, using the official system's roll dialog at the highest blight level just crossed.
- Hope for each party explorer on the GM panel, and each player's own Hope on the player window.
- A chat card for a move, for blight crossed, and for supply spent.
- A read-only player window, kept in sync from the published delve snapshot.
- English localization, an MIT license, and a release workflow that attaches `module.json` and `module.zip` when a `v*` tag is pushed.
