# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - Unreleased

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
