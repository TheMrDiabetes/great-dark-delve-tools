/**
 * Chat cards for a move, a blight crossing, and supply spent.
 * Card text is localized here. The template only places those strings.
 */

import { MODULE_ID } from "./constants.mjs";

/**
 * @param {{ title: string, lines: string[], kind: string, delveId?: string|null }} card
 */
export async function postCard(card) {
  const render = foundry.applications.handlebars?.renderTemplate;
  if (!render) {
    console.error(`${MODULE_ID} | renderTemplate is not available`);
    return;
  }
  const content = await render(`modules/${MODULE_ID}/templates/chat-card.hbs`, {
    title: card.title,
    lines: card.lines.filter(Boolean),
    kind: card.kind,
  });
  await ChatMessage.create({
    content,
    speaker: { alias: card.title },
    flags: {
      [MODULE_ID]: {
        kind: card.kind,
        delveId: card.delveId ?? null,
      },
    },
  });
}

/**
 * @param {string} delveName
 * @param {import("./model.mjs").MoveSuccess} result
 */
export async function postMove(delveName, result) {
  const title = delveName || game.i18n.localize("GDDT.GM.Unnamed");
  const lines = [
    game.i18n.localize(result.direction > 0 ? "GDDT.Chat.Advanced" : "GDDT.Chat.Retreated"),
  ];
  const label = result.delve.zones[result.to]?.label;
  lines.push(label
    ? game.i18n.format("GDDT.Chat.NowAt", { label })
    : game.i18n.localize("GDDT.Chat.NowAtUnnamed"));
  if (!(result.blight > 0)) {
    lines.push(game.i18n.localize(result.blightMissing ? "GDDT.Chat.BlightMissing" : "GDDT.Chat.NoBlight"));
  }
  await postCard({ title, lines, kind: "move", delveId: result.delve.id });

  if (result.blight > 0) {
    await postCard({
      title: game.i18n.localize("GDDT.Chat.BlightTitle"),
      lines: [
        game.i18n.format("GDDT.Chat.BlightCrossed", { level: result.blight }),
        game.i18n.localize("GDDT.Chat.BlightAsked"),
      ],
      kind: "blight",
      delveId: result.delve.id,
    });
  }
}

/**
 * @param {import("./model.mjs").SupplyRequest} request
 */
export async function postSupplyOpen(request) {
  await postCard({
    title: game.i18n.localize("GDDT.Chat.SupplyTitle"),
    lines: [game.i18n.format("GDDT.Chat.SupplyOpen", { requested: request.requested })],
    kind: "supply",
    delveId: request.delveId,
  });
}

/**
 * @param {import("./model.mjs").SupplyRequest} request
 * @param {import("./model.mjs").SupplyClaim} claim
 */
export async function postSupplyClaim(request, claim) {
  const groupSpent = request.claims.reduce((sum, entry) => sum + entry.spent, 0);
  const lines = [
    game.i18n.format(claim.shortfall > 0 ? "GDDT.Chat.SupplyShort" : "GDDT.Chat.SupplySpent", {
      name: claim.actorName,
      spent: claim.spent,
      short: claim.shortfall,
      offered: claim.offered,
    }),
    game.i18n.format("GDDT.Chat.SupplyTally", {
      spent: groupSpent,
      requested: request.requested,
      short: Math.max(0, request.requested - groupSpent),
    }),
  ];
  await postCard({
    title: game.i18n.localize("GDDT.Chat.SupplyTitle"),
    lines,
    kind: "supply",
    delveId: request.delveId,
  });
}

/**
 * @param {import("./model.mjs").SupplyRequest} request
 */
export async function postSupplyClose(request) {
  const groupSpent = request.claims.reduce((sum, entry) => sum + entry.spent, 0);
  const short = Math.max(0, request.requested - groupSpent);
  await postCard({
    title: game.i18n.localize("GDDT.Chat.SupplyTitle"),
    lines: [game.i18n.format(short > 0 ? "GDDT.Chat.SupplyCloseShort" : "GDDT.Chat.SupplyClose", {
      spent: groupSpent,
      requested: request.requested,
      short,
    })],
    kind: "supply",
    delveId: request.delveId,
  });
}
