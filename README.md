# Great Dark Delve Tools

A small, unofficial companion for [Coriolis: The Great Dark](https://github.com/hodpub/coriolis-tgd) on Foundry VTT. It gives the GM a delve panel: where the crew is, what they have explored, how much supply the crew has, each explorer's Hope, a way to ask the table to spend supply, and a prompt to roll blight armor after a move.

Players get a read-only window with the path the GM has chosen to show, the crew's position, the crew's supply, and their own Hope.

**This project is unofficial and is not affiliated with, endorsed by, or published by Free League.** It does not include rules text, tables, art, or other material from the Coriolis books. You type blight levels and delve names yourself. The module reads characters, supply, Hope, and armor from the official `coriolis-tgd` system, and it opens that system's roll dialog for blight armor.

## Install

You need Foundry VTT **v14** and the **Coriolis: The Great Dark** system (`coriolis-tgd`) already installed and enabled in the world.

The manifest URL is:

`https://github.com/TheMrDiabetes/great-dark-delve-tools/releases/latest/download/module.json`

That address starts working after the first version tag is published. Pushing a tag named `v0.1.0` (or a later `vX.Y.Z`) runs a GitHub Action that builds `module.zip` and attaches it, with `module.json`, to the release. Do that from the GitHub Releases page, or by pushing the tag. The module does not publish a release by itself.

1. In Foundry, open **Setup** and go to **Add-on Modules**.
2. Choose **Install Module**.
3. Paste the manifest URL and install.
4. In your world, enable **Coriolis: The Great Dark**, then enable **Great Dark Delve Tools**.

Foundry will refuse to enable this module if `coriolis-tgd` is not installed.

The first time a GM opens the world with the module on, it creates a journal entry named **Great Dark Delve Tools**. That journal holds the saved delves and is hidden from players. Leave it where it is. Deleting it deletes the delves.

## Compatibility

| Piece | Version |
| --- | --- |
| Foundry VTT | 14 (`minimum` and `verified` are both 14) |
| System | `coriolis-tgd`, read against 2.1.1 |
| Module | 0.1.0 |
| License | MIT |

The system itself is GPL-3. This module does not copy its files. It uses Foundry's document data and the roll dialog the system publishes for other modules.

## For the GM

Open the world. On the left-hand controls, choose the **Tokens** tool, then the **route** icon labeled **Delve tools**.

The panel keeps the tab you picked when it refreshes. A strip across the top shows the delve name, the crew's grid coordinate, the crew's supply, and the party's Hope added together.

1. On **Setup**, start a delve with a name, a class label of your own, and how many zones to lay out in a column. The first zone starts explored so the crew has somewhere to stand. The rest start hidden, each connected to the next. Load, rename, or delete a delve from the same tab.
2. On **Crew**, pick the crew sheet. The supply total is the one that sheet already calculates. Tick the explorers who are on the delve. Blight rolls and the Hope list use those ticks. **Use crew roster** copies the crew sheet's roles.
3. On **Delve**, the map is a letter-and-number grid. Explored zones are filled in. The crew's zone is highlighted. In **Move crew**, zones connected to the crew are dashed: click one, or use the button under the map, and the crew walks there. The zone they enter is marked explored. **Back** retraces the path they actually walked.
4. **Edit zones** to click an empty square and add a zone. A new zone links to the zones directly beside it (not diagonally). Select a zone to type its label and blight, to connect or disconnect another zone, or to remove it. **Reveal** clicks a zone to show or hide it on the player map. **Show blight to players** is a separate toggle, for blight on ground the crew has not explored.
5. Leave blight blank until you decide it. Zero means you entered no blight. A blank is not the same as zero.
6. A chat card names each step by its coordinate and label. If the blight on the zone they just entered is above zero, each affected player is asked to roll blight armor in the official dialog. If a player is offline, the prompt comes to you. A jump (a move to a zone that is not connected) uses the blight on the zone they enter, not the zones they skipped.
7. On **Supply**, type a number and choose **Send request**. Each player gets a window, offers an amount, and their Supply item is reduced. The bar fills as claims come in. If someone offers more than they have, only what they have is taken and the rest is marked short. **Close request** when you are done. Another chat card records the result.

**Record** spends an explorer's supply without a player at the keyboard. Use it when you are testing, or when someone has stepped away. While a request is open, each explorer also has a **Spend** button for the same thing.

The eye icon in the window's header opens the same view the players see.

A delve saved by version 0.1.0 has no map. Opening one lays its zones down column A, each connected to the next, and keeps the crew's place, the labels, the blight, and what players were allowed to see.

## For players

Use the same **route** icon under **Tokens**. The window is read-only.

You see the same kind of grid the GM uses, but only the zones the crew has explored and any zone the GM has chosen to reveal. Lines are drawn only between those zones. An unexplored branch is not drawn, and its name is not sent to your screen. You do not see a blight level until that ground is explored or the GM reveals it. You see where the crew is, the path they have walked, the crew's supply total, and your own Hope, not anyone else's.

When the GM asks for supply, a prompt opens on its own. Offer an amount, or offer nothing. The tally updates as other people claim. Your official Supply item is what gets spent.

When the crew enters blight, you get a yes/no prompt and then the system's blight armor roll, with the level already filled in. You can still change that number before you roll.

## What this module does not do

It is not a character builder. It does not track XP, debriefs, crew-point spending, or faction standing. It does not generate artifacts, light the scene, or replace the Year Zero Engine combat module.

## Roadmap

- **0.2.0** — a delve scene generator, so a saved delve can lay out a scene for the table.
- Later versions can add GM notes on a zone. They will stay notes you write, not text from the books.

## For testers

The module exposes a small console hook after the world is ready. Open the browser console with F12 and paste:

```javascript
const api = game.modules.get("great-dark-delve-tools").api;
await api.startDelve({ name: "Smoke test", depth: 3 });
await api.advance();
await api.addZone({ col: 1, row: 2, label: "Side" });
await api.moveTo("B2");
await api.back();
await api.disconnect("A2", "A3");
await api.jumpTo("A3");
await api.connect("A2", "B2");
await api.requestSupply(4);
api.getState();
```

`startDelve`, `advance`, `retreat`, `back`, `moveTo`, `jumpTo`, `addZone`, `removeZone`, `connect`, `disconnect`, and `requestSupply` are for a GM. `advance` walks the only connection that leads onward. If two or more do, it refuses and lists them, and you choose with `moveTo`. `retreat` and `back` retrace the path the crew walked. `moveTo` and `jumpTo` take a coordinate (`"B3"`), a zone id, or an index. `addZone` links the new square to zones directly beside it. `connect` and `disconnect` take two targets.

Moves post the same chat card as the buttons. The card names the zone by its coordinate and, when you typed one, its label. If that zone has no blight level, the card says "Blight crossed: none". A GM's `getState()` is the saved delve. A player's `getState()` is only the revealed snapshot: hidden zones, their coordinates, their labels, and their blight are not in it.

Reload the world after installing a new build so this hook is current. The version in Setup should read `0.1.0`.

`advance` posts a chat card. If the zone's blight is above zero, each explorer gets a whispered card with **Roll blight armor**. That button calls the official armor roll. A player who is online also gets one Yes/No dialog. The GM does not get that dialog. The GM can press the chat button for any explorer. If the roll cannot open, the reason is a `console.warn` from `great-dark-delve-tools`.

## Development

The delve, reveal, and supply math lives in `scripts/model.mjs` and does not need Foundry.

```bash
npm test
npm run lint
```

`npm test` runs with Node and does not install Foundry. `npm run lint` needs `npm install` once.

## License

[MIT](LICENSE). Copyright 2026 Andrew Wilson.
