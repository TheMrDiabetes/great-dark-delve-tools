/**
 * Group supply request. Players claim over the socket. The active GM
 * deducts official Supply items and publishes the running tally.
 */

import { SOCKET } from "./constants.mjs";
import { postSupplyClaim, postSupplyClose, postSupplyOpen } from "./chat.mjs";
import { applyClaim } from "./model.mjs";
import { getState, saveState } from "./state.mjs";
import { adjustSupply, crewExplorers, describeSupplyItem, explorerActors, resolveCrew, supplyItem } from "./system.mjs";
import { notify } from "./ui.mjs";

let queue = Promise.resolve();

/**
 * @param {object} payload
 * @returns {Promise<void>}
 */
export function processClaim(payload) {
  const run = queue.then(() => applyPayload(payload));
  queue = run.catch((error) => {
    console.error(error);
    notify("error", "GDDT.Warn.ClaimFailed");
  });
  return run;
}

/**
 * Players emit a claim. The GM applies it on this client, because a socket
 * is not delivered back to the sender and players cannot write the journal.
 * @param {object} payload
 */
export function submitClaim(payload) {
  const body = {
    action: "claim",
    requestId: payload.requestId ?? null,
    actorId: payload.actorId,
    userId: payload.userId || game.user.id,
    actorName: payload.actorName ?? "",
    offered: payload.offered,
    manual: Boolean(payload.manual) && game.user.isGM,
  };
  if (game.user.isGM) return processClaim(body);
  game.socket.emit(SOCKET, { ...body, manual: false });
  notify("info", "GDDT.Supply.Sent");
  return Promise.resolve();
}

/**
 * @param {number} amount
 * @param {string|null} delveId
 */
export async function openRequest(amount, delveId) {
  if (!game.user.isGM) return;
  const state = getState();
  if (state.supplyRequest?.status === "open") {
    notify("warn", "GDDT.Warn.RequestOpen");
    return;
  }
  const requested = Math.floor(Number(amount));
  if (!Number.isFinite(requested) || requested <= 0) {
    notify("warn", "GDDT.Warn.NeedAmount");
    return;
  }
  state.supplyRequest = {
    id: foundry.utils.randomID(),
    delveId,
    requested,
    status: "open",
    claims: [],
  };
  await saveState(state);
  await postSupplyOpen(state.supplyRequest, claimTargets(state));
  game.socket.emit(SOCKET, { action: "supply-prompt", requestId: state.supplyRequest.id });
}

/**
 * Explorers who can be asked to spend: the delve party, else the crew roles.
 * @param {import("./model.mjs").ModuleState} state
 * @returns {{ id: string, name: string }[]}
 */
function claimTargets(state) {
  const delve = state.delves?.[state.activeDelveId];
  const fromParty = (delve?.party ?? [])
    .map((id) => game.actors.get(id))
    .filter((actor) => actor?.type === "explorer");
  const actors = fromParty.length ? fromParty : crewExplorers(resolveCrew(state));
  const list = actors.length ? actors : explorerActors();
  return list.map((actor) => ({ id: actor.id, name: actor.name }));
}

export async function closeRequest() {
  if (!game.user.isGM) return;
  const state = getState();
  const request = state.supplyRequest;
  if (!request || request.status !== "open") return;
  request.status = "closed";
  state.supplyRequest = request;
  await saveState(state);
  await postSupplyClose(request);
}

/**
 * @param {object} payload
 */
async function applyPayload(payload) {
  if (!game.user.isGM) return;
  const state = getState();
  const request = state.supplyRequest;
  if (!request || request.status !== "open") return;
  if (payload.requestId && payload.requestId !== request.id) return;

  const actor = game.actors.get(payload.actorId);
  if (!actor || actor.type !== "explorer") {
    notify("warn", "GDDT.Warn.NoActor");
    return;
  }
  if (!payload.manual && !playerMaySpend(actor, payload.userId)) {
    notify("warn", "GDDT.Warn.ClaimRejected", { name: actor.name });
    return;
  }

  const item = supplyItem(actor);
  const described = describeSupplyItem(item);
  if (described && item) described.isSupply = true;
  const available = described?.isSupply ? Math.max(0, Math.floor(Number(described.quantity) || 0)) : 0;
  const result = applyClaim({
    claims: request.claims,
    requested: request.requested,
    actorId: actor.id,
    userId: payload.userId,
    actorName: actor.name,
    offered: payload.offered,
    available,
    manual: Boolean(payload.manual),
  });
  const previous = request.claims.find((claim) => claim.actorId === actor.id);
  if (previous && previous.offered === result.claims.find((claim) => claim.actorId === actor.id)?.offered && result.delta === 0) {
    return;
  }
  if (!item && result.personalShortfall > 0) {
    notify("warn", "GDDT.Supply.NoItem", { name: actor.name });
  }
  if (result.delta !== 0) {
    const updated = await adjustSupply(actor, result.delta);
    if (!updated.ok) {
      notify("warn", "GDDT.Supply.NoItem", { name: actor.name });
      return;
    }
  }

  request.claims = result.claims;
  state.supplyRequest = request;
  await saveState(state);
  const claim = result.claims.find((entry) => entry.actorId === actor.id);
  if (claim) await postSupplyClaim(request, claim);
}

/**
 * @param {Actor} actor
 * @param {string} userId
 * @returns {boolean}
 */
function playerMaySpend(actor, userId) {
  const user = game.users.get(userId);
  if (!user || user.isGM) return false;
  if (user.character?.id === actor.id) return true;
  try {
    return actor.testUserPermission(user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER);
  } catch (error) {
    console.error(error);
    return false;
  }
}
