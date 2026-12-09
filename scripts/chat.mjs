/**
 * Chat cards for a move, a blight crossing, and supply spent.
 * Card text is localized here. The template only places those strings.
 */

import { MODULE_ID } from "./constants.mjs";
import { zonePlaceParts } from "./model.mjs";
import { rollBlightArmor, userOwnsActor } from "./system.mjs";
import { escapeHtml, notifyText } from "./ui.mjs";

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
  if (card.flags) Object.assign(data.flags[MODULE_ID], card.flags);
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
  const place = placeText(result.delve.zones[result.to]);
  const from = placeText(result.delve.zones[result.from]);
  let arrived;
  if (result.back) arrived = game.i18n.format("GDDT.Chat.WentBack", { place });
  else if (result.jump) arrived = game.i18n.format("GDDT.Chat.Jumped", { from, place });
  else arrived = game.i18n.format("GDDT.Chat.MovedTo", { from, place });
  const lines = [arrived];
  if (result.blight > 0) {
    lines.push(game.i18n.format("GDDT.Chat.BlightCrossed", { level: result.blight }));
  } else {
    lines.push(game.i18n.localize(result.blightMissing ? "GDDT.Chat.BlightMissing" : "GDDT.Chat.NoBlight"));
  }
  await postCard({ title, lines, kind: "move", delveId: result.delve.id });
  notifyText("info", lines.join(" "));
}

/**
 * @param {import("./model.mjs").DelveZone|undefined} zone
 * @returns {string}
 */
function placeText(zone) {
  const parts = zonePlaceParts(zone);
  if (!parts.label) return parts.coord;
  return game.i18n.format("GDDT.Chat.PlaceNamed", parts);
}

/**
 * A whispered card with a roll button, so the prompt is visible even when
 * a dialog is buried under the panel. Recipients are the character's
 * player and every GM.
 * @param {{ actorId: string, actorName: string, level: number, delveId?: string|null, whisper: string[] }} prompt
 */
export async function postBlightPrompt(prompt) {
  const button = `<p><a class="gddt-roll-blight" data-gddt-actor="${escapeHtml(prompt.actorId)}" data-gddt-level="${Number(prompt.level)}">${escapeHtml(game.i18n.localize("GDDT.Chat.RollBlight"))}</a></p>`;
  return postCard({
    title: game.i18n.localize("GDDT.Chat.BlightTitle"),
    lines: [
      game.i18n.format("GDDT.Chat.BlightFor", { name: prompt.actorName, level: prompt.level }),
    ],
    kind: "blight",
    delveId: prompt.delveId ?? null,
    extra: button,
    whisper: prompt.whisper,
    flags: { blightRoll: { actorId: prompt.actorId, level: Number(prompt.level) } },
  });
}

/**
 * @param {import("./model.mjs").SupplyRequest} request
 * @param {{ id: string, name: string }[]} explorers
 */
export async function postSupplyOpen(request, explorers = []) {
  const buttons = explorers.map((explorer) => (
    `<a class="gddt-claim" data-gddt-actor="${escapeHtml(explorer.id)}">${escapeHtml(game.i18n.format("GDDT.Supply.ClaimFor", { name: explorer.name }))}</a>`
  )).join(" ");
  return postCard({
    title: game.i18n.localize("GDDT.Chat.SupplyTitle"),
    lines: [game.i18n.format("GDDT.Chat.SupplyOpen", { requested: request.requested })],
    kind: "supply",
    delveId: request.delveId,
    extra: buttons ? `<p class="gddt-claims">${buttons}</p>` : "",
    flags: {
      requestId: request.id,
      claimActors: explorers.map((explorer) => ({ id: explorer.id, name: explorer.name })),
    },
  });
}

/**
 * Clicks on blight and supply cards. Registered from init so every client
 * binds cards as they render. A capture listener covers a card that was
 * drawn before the hook, which is what happened for the player session.
 * data-action is not used: the chat log treats that as its own button.
 */
export function registerChatRolls() {
  if (registerChatRolls.done) return;
  registerChatRolls.done = true;
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const root = messageRoot(message, html);
    if (!root?.querySelectorAll) {
      console.warn(`${MODULE_ID} | renderChatMessageHTML had no element`, message?.id);
      return;
    }
    const flags = message?.flags?.[MODULE_ID] ?? {};
    const buttons = root.querySelectorAll(".gddt-roll-blight, .gddt-claim");
    if ((flags.blightRoll || flags.claimActors) && !buttons.length) {
      console.warn(`${MODULE_ID} | chat card ${message.id} rendered without its buttons`);
    }
    for (const button of buttons) button.dataset.gddtBound = "1";
  });
  document.addEventListener("click", (event) => {
    const node = event.target instanceof Element ? event.target : event.target?.parentElement;
    const button = node?.closest?.(".gddt-roll-blight, .gddt-claim");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const messageId = button.closest("[data-message-id]")?.dataset?.messageId;
    const message = game.messages?.get(messageId);
    if (button.classList.contains("gddt-roll-blight")) handleRollClick(button, message);
    else handleClaimClick(button, message);
  }, true);
}

/**
 * @param {ChatMessage|undefined} message
 * @param {unknown} html
 * @returns {HTMLElement|null}
 */
function messageRoot(message, html) {
  if (html instanceof HTMLElement) return html;
  if (html?.[0] instanceof HTMLElement) return html[0];
  return message?.element ?? null;
}

/**
 * @param {HTMLElement} button
 * @param {ChatMessage|undefined} message
 */
function handleRollClick(button, message) {
  const stored = message?.getFlag?.(MODULE_ID, "blightRoll") ?? {};
  const actorId = button.dataset.gddtActor || stored.actorId;
  const level = Number(button.dataset.gddtLevel ?? stored.level);
  const actor = game.actors.get(actorId);
  if (!actor) {
    console.warn(`${MODULE_ID} | blight button has no actor`, actorId);
    return;
  }
  if (!mayRollFor(actor)) {
    console.warn(`${MODULE_ID} | ${game.user.name} cannot roll blight armor for ${actor.name}`);
    notifyText("warn", game.i18n.format("GDDT.Warn.ClaimRejected", { name: actor.name }));
    return;
  }
  rollBlightArmor(actor, level).catch((error) => {
    console.warn(`${MODULE_ID} | blight button failed`, error);
  });
}

/**
 * @param {HTMLElement} button
 * @param {ChatMessage|undefined} message
 */
function handleClaimClick(button, message) {
  const actorId = button.dataset.gddtActor;
  const requestId = message?.getFlag?.(MODULE_ID, "requestId") ?? null;
  if (!actorId) {
    console.warn(`${MODULE_ID} | supply button has no explorer`);
    return;
  }
  claimFromChat(actorId, requestId).catch((error) => {
    console.warn(`${MODULE_ID} | supply button failed`, error);
  });
}

/**
 * The GM can roll for any explorer. A player can roll for their own.
 * @param {Actor} actor
 * @returns {boolean}
 */
function mayRollFor(actor) {
  const owns = userOwnsActor(actor);
  if (!owns) console.warn(`${MODULE_ID} | ${game.user.name} is not an owner of ${actor.name}`);
  return owns;
}

/**
 * @param {string} actorId
 * @param {string|null} requestId
 */
async function claimFromChat(actorId, requestId) {
  const { offerSupply } = await import("./offer.mjs");
  const { getPublic } = await import("./state.mjs");
  const actor = game.actors.get(actorId);
  if (!actor) {
    console.warn(`${MODULE_ID} | supply button actor is missing`, actorId);
    return;
  }
  const request = getPublic().supplyRequest;
  if (!request || request.status !== "open" || (requestId && request.id !== requestId)) {
    console.warn(`${MODULE_ID} | supply button ignored; no open request`, requestId);
    notifyText("warn", game.i18n.localize("GDDT.Supply.Closed"));
    return;
  }
  await offerSupply(actor, {
    id: request.id,
    requested: request.requested,
    groupSpent: (request.claims ?? []).reduce((sum, claim) => sum + (Number(claim.spent) || 0), 0),
    holders: request.holders,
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
