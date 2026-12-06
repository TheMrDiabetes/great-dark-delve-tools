/**
 * Chat cards for a move, a blight crossing, and supply spent.
 * Card text is localized here. The template only places those strings.
 */

import { MODULE_ID } from "./constants.mjs";
import { escapeHtml, notifyText } from "./ui.mjs";
import { rollBlightArmor } from "./system.mjs";

/**
 * @param {{ title: string, lines: string[], kind: string, delveId?: string|null, extra?: string, whisper?: string[] }} card
 */
export async function postCard(card) {
  const content = cardHtml(card);
  const data = {
    content,
    speaker: { alias: card.title },
    flags: {
      [MODULE_ID]: {
        kind: card.kind,
        delveId: card.delveId ?? null,
      },
    },
  };
  if (card.whisper?.length) data.whisper = card.whisper;
  try {
    return await ChatMessage.create(data);
  } catch (error) {
    console.error(`${MODULE_ID} | chat card failed`, error);
    notifyText("warn", card.lines.filter(Boolean).join(" "));
    return null;
  }
}

/**
 * HTML built here so a missing template loader cannot skip the card.
 * @param {{ title: string, lines: string[], kind: string, extra?: string }} card
 * @returns {string}
 */
function cardHtml(card) {
  const lines = card.lines.filter(Boolean).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const extra = card.extra ?? "";
  return `<section class="gddt-card gddt-card--${escapeHtml(card.kind)}"><h4>${escapeHtml(card.title)}</h4>${lines ? `<ul>${lines}</ul>` : ""}${extra}</section>`;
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
  if (result.blight > 0) {
    lines.push(game.i18n.format("GDDT.Chat.BlightCrossed", { level: result.blight }));
  } else {
    lines.push(game.i18n.localize(result.blightMissing ? "GDDT.Chat.BlightMissing" : "GDDT.Chat.NoBlight"));
  }
  await postCard({ title, lines, kind: "move", delveId: result.delve.id });
  notifyText("info", lines.join(" "));
}

/**
 * A whispered card with a roll button, so the prompt is visible even when
 * a dialog is buried under the panel. Recipients are the character's
 * player and every GM.
 * @param {{ actorId: string, actorName: string, level: number, delveId?: string|null, whisper: string[] }} prompt
 */
export async function postBlightPrompt(prompt) {
  const button = `<p><a class="button" data-action="gddt-roll-blight" data-actor-id="${escapeHtml(prompt.actorId)}" data-level="${Number(prompt.level)}">${escapeHtml(game.i18n.localize("GDDT.Chat.RollBlight"))}</a></p>`;
  return postCard({
    title: game.i18n.localize("GDDT.Chat.BlightTitle"),
    lines: [
      game.i18n.format("GDDT.Chat.BlightFor", { name: prompt.actorName, level: prompt.level }),
    ],
    kind: "blight",
    delveId: prompt.delveId ?? null,
    extra: button,
    whisper: prompt.whisper,
  });
}

/**
 * Clicks on blight cards. Registered once, for both chat render hooks.
 */
export function registerChatRolls() {
  const onRender = (_message, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root?.querySelectorAll) return;
    for (const button of root.querySelectorAll("[data-action='gddt-roll-blight']")) {
      button.addEventListener("click", async (event) => {
        event.preventDefault();
        const actor = game.actors.get(button.dataset.actorId);
        if (!actor) return;
        const allowed = game.user.isGM
          || game.user.character?.id === actor.id
          || actor.testUserPermission?.(game.user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER);
        if (!allowed) return;
        await rollBlightArmor(actor, Number(button.dataset.level));
      });
    }
  };
  Hooks.on("renderChatMessageHTML", onRender);
  Hooks.on("renderChatMessage", onRender);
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
