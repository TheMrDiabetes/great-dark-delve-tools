/**
 * The amount dialog shared by the chat card and the player window.
 * Players cannot write the delve, so a confirmed amount is sent to the GM.
 */

import { MODULE_ID } from "./constants.mjs";
import { fairRemainingShare } from "./model.mjs";
import { explorerSupply, userOwnsActor } from "./system.mjs";
import { notify } from "./ui.mjs";

/**
 * @param {Actor} actor
 * @param {{ id?: string|null, requested?: number, groupSpent?: number, holders?: number }} request
 */
export async function offerSupply(actor, request = {}) {
  if (!actor) {
    console.warn(`${MODULE_ID} | supply offer has no explorer`);
    return;
  }
  if (!userOwnsActor(actor)) {
    console.warn(`${MODULE_ID} | ${game.user.name} is not an owner of ${actor.name}`);
    notify("warn", "GDDT.Warn.ClaimRejected", { name: actor.name });
    return;
  }
  const held = explorerSupply(actor);
  const suggestion = fairRemainingShare({
    requested: request.requested,
    groupSpent: request.groupSpent,
    holders: request.holders,
    held,
  });
  const offered = await askAmount(actor.name, suggestion, held);
  if (offered == null) {
    console.warn(`${MODULE_ID} | ${game.user.name} closed the supply dialog for ${actor.name}`);
    return;
  }
  if (!(offered > 0)) {
    console.warn(`${MODULE_ID} | rejected a blank or zero supply offer for ${actor.name}`);
    notify("warn", "GDDT.Supply.NeedPositive");
    return;
  }
  const { submitClaim } = await import("./supply.mjs");
  await submitClaim({
    requestId: request.id ?? null,
    actorId: actor.id,
    userId: game.user.id,
    actorName: actor.name,
    offered,
    manual: game.user.isGM,
  });
}

/**
 * @param {string} actorName
 * @param {number} suggestion
 * @param {number} held
 * @returns {Promise<number|null>}
 */
export async function askAmount(actorName, suggestion, held) {
  const wrap = document.createElement("div");
  wrap.className = "gddt-amount-dialog";
  const label = document.createElement("label");
  label.textContent = game.i18n.format("GDDT.Supply.AmountFor", { name: actorName, held });
  label.style.display = "block";
  label.style.marginBottom = "0.5rem";
  const input = document.createElement("input");
  input.type = "number";
  input.name = "amount";
  input.min = "1";
  input.step = "1";
  input.value = String(Math.max(0, suggestion));
  Object.assign(input.style, {
    display: "block",
    width: "8rem",
    padding: "0.4rem 0.5rem",
    background: "#1c140f",
    color: "#f6efe2",
    border: "1px solid #c4a46a",
    borderRadius: "4px",
    fontSize: "1.05rem",
  });
  label.append(input);
  wrap.append(label);
  const result = await foundry.applications.api.DialogV2.prompt({
    window: { title: game.i18n.format("GDDT.Supply.ClaimFor", { name: actorName }) },
    content: wrap,
    rejectClose: false,
    ok: {
      callback: (_event, button) => {
        const raw = button.form?.elements?.amount?.value ?? input.value;
        if (raw === "" || raw == null) return null;
        return Number(raw);
      },
    },
  });
  if (result == null || Number.isNaN(Number(result))) return null;
  return Number(result);
}
