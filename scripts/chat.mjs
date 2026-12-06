/**
 * Chat cards for a move, a blight crossing, and supply spent.
 * Card text is localized here. The template only places those strings.
 */

import { MODULE_ID } from "./constants.mjs";
import { arrivalPhrase } from "./model.mjs";
import { rollBlightArmor } from "./system.mjs";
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
  const lines = [
    game.i18n.localize(result.direction > 0 ? "GDDT.Chat.Advanced" : "GDDT.Chat.Retreated"),
  ];
  const label = result.delve.zones[result.to]?.label;
  const phrase = arrivalPhrase(result.direction, label);
  if (phrase === "back") lines.push(game.i18n.localize("GDDT.Chat.NowAtBack"));
  else if (phrase === "back-named") lines.push(game.i18n.format("GDDT.Chat.NowAtBackNamed", { label }));
  else if (phrase === "forward-named") lines.push(game.i18n.format("GDDT.Chat.NowAt", { label }));
  else lines.push(game.i18n.localize("GDDT.Chat.NowAtUnnamed"));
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
 * Clicks on blight and supply cards. Only the v14 HTML chat hook.
 * data-action is not used: the chat log treats that as its own button and swallows the click.
 */
export function registerChatRolls() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root?.querySelectorAll) return;
    for (const button of root.querySelectorAll(".gddt-roll-blight")) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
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
          return;
        }
        rollBlightArmor(actor, level).catch((error) => {
          console.warn(`${MODULE_ID} | blight button failed`, error);
        });
      });
    }
    for (const button of root.querySelectorAll(".gddt-claim")) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const actorId = button.dataset.gddtActor;
        const requestId = message?.getFlag?.(MODULE_ID, "requestId") ?? null;
        claimFromChat(actorId, requestId).catch((error) => {
          console.warn(`${MODULE_ID} | supply button failed`, error);
        });
      });
    }
  });
}

/**
 * The GM can roll for any explorer. A player can roll for their own.
 * @param {Actor} actor
 * @returns {boolean}
 */
function mayRollFor(actor) {
  if (game.user.isGM) return true;
  if (game.user.character?.id === actor.id) return true;
  try {
    return Boolean(actor.testUserPermission?.(game.user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER));
  } catch (error) {
    console.warn(`${MODULE_ID} | permission check failed`, error);
    return false;
  }
}

/**
 * @param {string} actorId
 * @param {string|null} requestId
 */
async function claimFromChat(actorId, requestId) {
  const { submitClaim } = await import("./supply.mjs");
  const actor = game.actors.get(actorId);
  if (!actor) return;
  const allowed = game.user.isGM || mayRollFor(actor);
  if (!allowed) {
    console.warn(`${MODULE_ID} | ${game.user.name} cannot spend supply for ${actor.name}`);
    return;
  }
  const wrap = document.createElement("div");
  const input = document.createElement("input");
  input.type = "number";
  input.name = "amount";
  input.min = "0";
  input.step = "1";
  input.value = "1";
  wrap.append(input);
  const offered = await foundry.applications.api.DialogV2.prompt({
    window: { title: game.i18n.format("GDDT.Supply.ClaimFor", { name: actor.name }) },
    content: wrap,
    rejectClose: false,
    ok: {
      callback: (_event, button) => Number(button.form?.elements?.amount?.value ?? input.value),
    },
  });
  if (offered == null || Number.isNaN(Number(offered))) return;
  await submitClaim({
    requestId,
    actorId: actor.id,
    userId: game.user.id,
    actorName: actor.name,
    offered,
    manual: game.user.isGM,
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
