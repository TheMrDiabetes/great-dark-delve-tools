/**
 * Socket entry point. One event name is shared, so every message carries
 * an action. Claims are applied only by the active GM.
 */

import { SOCKET } from "./constants.mjs";
import { enqueuePrompt, promptLocal } from "./blight.mjs";
import { SupplyPrompt } from "./apps/supply-prompt.mjs";
import { processClaim } from "./supply.mjs";

let registered = false;

export function registerSocket() {
  if (registered) return;
  registered = true;
  game.socket.on(SOCKET, (payload) => {
    route(payload).catch((error) => console.error(error));
  });
}

/**
 * The GM Foundry treats as the table's active GM. Claims are applied once.
 * @returns {boolean}
 */
export function isResponsibleGm() {
  const active = game.users.activeGM;
  if (active) return active.id === game.user.id;
  return Boolean(game.user.isGM);
}

/**
 * @param {object} payload
 */
async function route(payload) {
  if (!payload || typeof payload !== "object") return;
  if (payload.action === "claim") {
    if (!isResponsibleGm()) return;
    await processClaim({ ...payload, manual: false });
    return;
  }
  if (payload.action === "supply-prompt") {
    if (game.user.isGM) return;
    await SupplyPrompt.open(payload.requestId);
    return;
  }
  if (payload.action === "blight-prompt") {
    if (payload.userId !== game.user.id) return;
    enqueuePrompt(() => promptLocal(payload.actorId, payload.blightLevel, payload.delveName));
  }
}
