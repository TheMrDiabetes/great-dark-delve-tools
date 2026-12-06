/**
 * Delve actions shared by the panel and the console test hook.
 */

import { postBlightPrompt, postMove } from "./chat.mjs";
import { promptParty } from "./blight.mjs";
import { createDelve, moveDelve } from "./model.mjs";
import { getState, saveState } from "./state.mjs";
import { crewExplorers, resolveCrew } from "./system.mjs";
import { notify } from "./ui.mjs";

/**
 * @param {number} direction
 */
export async function performMove(direction) {
  if (!game.user.isGM) return { ok: false, reason: "not-gm" };
  const state = getState();
  const delve = state.delves[state.activeDelveId];
  if (!delve) {
    notify("warn", "GDDT.Warn.NoDelve");
    return { ok: false, reason: "no-delve" };
  }
  const result = moveDelve(delve, direction);
  if (!result.ok) {
    notify("warn", "GDDT.Warn.Edge");
    return result;
  }
  state.delves[delve.id] = result.delve;
  await saveState(state);
  await postMove(result.delve.name, result);
  if (result.blight > 0) {
    for (const actor of partyActors(result.delve)) {
      await postBlightPrompt({
        actorId: actor.id,
        actorName: actor.name,
        level: result.blight,
        delveId: result.delve.id,
        whisper: blightAudience(actor),
      });
    }
    promptParty(result.delve, result.blight);
  }
  return result;
}

/**
 * @param {{ name?: string, delveClass?: string, depth?: number, party?: string[] }} input
 */
export async function startDelve(input = {}) {
  if (!game.user.isGM) return null;
  const name = String(input.name ?? "").trim();
  if (!name) {
    notify("warn", "GDDT.Warn.NeedName");
    return null;
  }
  const state = getState();
  const delve = createDelve({
    name,
    delveClass: input.delveClass,
    depth: input.depth,
    party: input.party,
  }, () => foundry.utils.randomID());
  if (!input.party) {
    const crew = resolveCrew(state);
    if (crew) delve.party = crewExplorers(crew).map((actor) => actor.id);
  }
  state.delves[delve.id] = delve;
  state.activeDelveId = delve.id;
  await saveState(state);
  return getState().delves[delve.id];
}

/**
 * @param {import("./model.mjs").Delve} delve
 * @returns {Actor[]}
 */
function partyActors(delve) {
  return (delve.party ?? []).map((id) => game.actors.get(id)).filter(Boolean);
}

/**
 * @param {Actor} actor
 * @returns {string[]}
 */
function blightAudience(actor) {
  const ids = new Set();
  for (const user of game.users) {
    if (user.isGM) ids.add(user.id);
    else if (user.character?.id === actor.id) ids.add(user.id);
    else {
      try {
        if (actor.testUserPermission(user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER)) ids.add(user.id);
      } catch (error) {
        console.error(error);
      }
    }
  }
  if (!ids.size && game.user?.id) ids.add(game.user.id);
  return [...ids];
}
