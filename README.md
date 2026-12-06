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
| Module | 0.1.0-beta.3 |
| License | MIT |

The system itself is GPL-3. This module does not copy its files. It uses Foundry's document data and the roll dialog the system publishes for other modules.

## For the GM

Open the world. On the left-hand controls, choose the **Tokens** tool, then the **route** icon labeled **Delve tools**.

1. Pick the crew sheet. The supply total is the one that sheet already calculates from the explorers in its roles. Hope for those explorers is listed under it.
2. Start a delve with a name, a class label of your own, and how many zones deep it goes. The first zone starts explored so the crew has somewhere to stand. The rest start hidden.
3. On each zone, type a blight level when you know it. Leave it blank if you do not. Tick **Show zone to players** or **Show blight to players** when you want them to see something they have not walked into yet.
4. The party starts as the explorers on the crew sheet. Change the ticks if someone stays behind. Blight rolls go to the ticked explorers.
5. **Advance** or **Retreat**. The zone the crew enters is marked explored. A chat card records the move. If the highest blight you entered on the ground they just crossed is above zero, each affected player is asked to roll blight armor in the official dialog. If a player is offline, the prompt comes to you.
6. To ask for supply, type a number and choose **Ask the crew**. Each player gets a window, offers an amount, and their Supply item is reduced. The panel shows a running total and what is still short. If someone offers more than they have, only what they have is taken and the rest is marked short. **Close request** when you are done. Another chat card records the result.

**Record a claim** spends an explorer's supply without a player at the keyboard. Use it when you are testing, or when someone has stepped away.

The eye icon in the window's header opens the same view the players see.

## For players

Use the same **route** icon under **Tokens**. The window is read-only.

You see the zones the crew has explored, plus any zone the GM has chosen to reveal. You do not see later zones, and you do not see a blight level until that ground is explored or the GM reveals it. You see the crew's supply total and your own Hope, not anyone else's.

When the GM asks for supply, a prompt opens on its own. Offer an amount, or offer nothing. The tally updates as other people claim. Your official Supply item is what gets spent.

When the crew crosses blight, you get a yes/no prompt and then the system's blight armor roll, with the level already filled in. You can still change that number before you roll.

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
await api.retreat();
await api.requestSupply(4);
api.getState();
```

`startDelve`, `advance`, `retreat`, and `requestSupply` are for a GM. `advance` and `retreat` post the same chat card as the buttons. If the ground you enter has no blight level, the card says "Blight crossed: none". A GM's `getState()` is the saved delve. A player's `getState()` is only the revealed snapshot.

Reload the world after installing a new beta so this hook is the new build. The version in Setup should read `0.1.0-beta.3`.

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
