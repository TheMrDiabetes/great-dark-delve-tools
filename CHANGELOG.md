# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The GM panel is a tabbed window with a status strip: delve name, crew coordinate, crew supply, and party Hope. The tabs are Delve, Supply, Crew, and Setup, and the selected tab stays put when the panel re-renders.
- Zones sit on a letter-and-number grid. Each zone connects to other zones. The GM can add and remove zones, and connect or disconnect them. A new zone links to the zones directly beside it.
- The crew walks to a connected zone, or jumps to one that is not connected. Back retraces the path they walked. Entering a zone marks it explored and asks for blight armor at the blight on that zone.
- The player window is the same grid, read-only. It draws only explored or revealed zones, and only the paths between those zones.
- The console hook can `moveTo`, `jumpTo`, `back`, `addZone`, `removeZone`, `connect`, and `disconnect`. `advance` follows the single onward connection.

### Changed

- A delve saved by 0.1.0, which had no grid, opens as one column. Each zone connects to the next. The crew's place, labels, blight, and reveal flags are kept.
- Chat cards for a move name the zone by its grid coordinate and label.
- `npm test` runs the test files by name, so the command works when the test runner does not walk a directory path.

### Fixed

- The Delve, Supply, Crew, and Setup buttons use their own click action. Foundry's built-in tab action was taking the click and then refusing it, because these buttons are not a Foundry tab group.
- The GM panel and the player window keep the size you set. Closing and opening them again uses that size, shrunk only when the browser is smaller than it.
- The panel fits on the screen at first open, the status strip stays put while the rest scrolls, and the map is short enough that the move buttons and the supply record section can be reached.
- A delve that is still one column no longer draws an empty column beside it. Empty squares for adding a zone appear while Edit zones is on.
- The player window's Hope strip is the explorer assigned to you, shown as value and maximum. Other explorers that same account owns are listed under their own heading.
- After a resize, the sheet fills the window. Foundry leaves a pixel height on the inner content from the first open, and the frame then changes around it, which left an empty band under the form.
- The status strip and tabs stay in place without `position: sticky`. With hardware acceleration off, that sticky header painted a black rectangle under the window. Only the tab body scrolls. The player window uses the same arrangement.
- The zone map keeps its height inside the scrolling tab. The tab is a column, and the map's overflow made its minimum height zero, so the layout crushed the grid. The blocks in each tab, and in the player window, no longer shrink.

## [0.1.0] - 2026-12-06

First stable release. It collects the beta.1 through beta.4 work.

### Added

- A GM delve panel for several delves, each with a name, a class label, a depth, a crew marker, and per-zone blight. Advancing or retreating marks the ground the crew enters. Players only receive zones and blight the GM has revealed or the crew has explored.
- Live crew supply from the official crew sheet, and a group supply request. Players offer an amount, the active GM reduces the official Supply equipment item, and a shortfall is recorded when someone cannot cover what they offered.
- Hope for the party on the GM panel, and Hope for every explorer a player owns on the player window, with that player's assigned character first.
- Chat cards for a move, for blight crossed, and for supply spent. The blight card has a roll button that opens the system's own blight-armor roll. The supply card and the player window share an amount dialog.
- A console API, `game.modules.get("great-dark-delve-tools").api`, for a GM smoke test.
- English localization, an MIT license, and a release workflow. A tag with a hyphen is a pre-release. `v0.1.0` is the stable package.

### Fixed

- The panel stays inside the window, scrolls, and uses one collapse marker per section.
- Supply spends write `system.quantity` on the automatic Supply equipment item, which is what the sheet's supply dots update.
- Blight armor opens through the armor item's `automate` method, with the published roll dialog as a fallback. A failure is a `console.warn`.
- Player clicks on the chat cards work. Ownership uses `actor.isOwner`. A spend the player cannot write is sent to the active GM.
- The amount box is readable on the dark theme, starts at that explorer's fair share of what is still short, and refuses zero or a blank amount.
- Explored, show-zone, and show-blight toggles show On or Off, with `aria-pressed`.

## [0.1.0-beta.4] - 2026-12-06

### Fixed

- Chat card buttons for blight rolls and supply spends work for players as well as the GM. Clicks are caught on every client, ownership uses `actor.isOwner`, and a spend the player cannot write is sent to the active GM. Each early return logs `console.warn`.
- The supply amount box is readable on the dark theme. It starts at that explorer's fair share of what is still short, and never above what they hold. Zero or a blank amount is refused.
- The player window lists Hope for every explorer that user owns, with their assigned character first.
- Explored, show-zone, and show-blight toggles show On or Off, a filled or empty mark, and `aria-pressed`.
- Offer supply on the player window opens the same amount dialog.

## [0.1.0-beta.3] - 2026-12-06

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
