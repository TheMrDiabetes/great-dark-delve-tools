/**
 * Delve actions shared by the panel and the console test hook.
 */

import { postBlightPrompt, postMove } from "./chat.mjs";
import { promptParty } from "./blight.mjs";
import { backDelve, createDelve, moveDelve, moveToZone } from "./model.mjs";
import { getState, saveState } from "./state.mjs";
import { crewExplorers, resolveCrew } from "./system.mjs";
import { notify } from "./ui.mjs";

const WARN = {
  start: "GDDT.Warn.Edge",
  end: "GDDT.Warn.Edge",
  branch: "GDDT.Warn.Branch",
  unconnected: "GDDT.Warn.Unconnected",
  same: "GDDT.Warn.SameZone",
  missing: "GDDT.Warn.NoZone",
  occupied: "GDDT.Warn.Occupied",
  full: "GDDT.Warn.Full",
  last: "GDDT.Warn.LastZone",
  "no-delve": "GDDT.Warn.NoDelve",
};

/**
 * Advance along the only forward connection, or step back.
 * A junction with more than one way onward is refused.
 * @param {number} direction
 */
export async function performMove(direction) {
  if (!game.user.isGM) return { ok: false, reason: "not-gm" };
  const delve = requireDelve();
  if (!delve) return { ok: false, reason: "no-delve" };
  return commitMove(moveDelve(delve, direction));
}

/**
 * Walk to a connected zone. Pass `{ jump: true }` to leave the paths.
 * `target` is a zone index, a zone id, or a coordinate such as "B3".
 * @param {number|string} target
 * @param {{ jump?: boolean }} [options]
 */
export async function performMoveTo(target, options = {}) {
  if (!game.user.isGM) return { ok: false, reason: "not-gm" };
  const delve = requireDelve();
  if (!delve) return { ok: false, reason: "no-delve" };
  return commitMove(moveToZone(delve, target, options));
}

/**
 * Retrace the path the crew walked.
 */
export async function performBack() {
  if (!game.user.isGM) return { ok: false, reason: "not-gm" };
  const delve = requireDelve();
  if (!delve) return { ok: false, reason: "no-delve" };
  return commitMove(backDelve(delve));
}

/**
 * Edit the active delve and save it. `mutator` returns `{ ok, delve }`.
 * @param {(delve: import("./model.mjs").Delve) => { ok: boolean, delve?: import("./model.mjs").Delve, reason?: string }} mutator
 */
export async function changeDelve(mutator) {
  if (!game.user.isGM) return { ok: false, reason: "not-gm" };
  const state = getState();
  const delve = state.delves[state.activeDelveId];
  if (!delve) {
    notify("warn", "GDDT.Warn.NoDelve");
    return { ok: false, reason: "no-delve" };
  }
  const result = mutator(delve);
  if (!result?.ok || !result.delve) {
    warnReason(result?.reason);
    return result ?? { ok: false, reason: "failed" };
  }
  state.delves[delve.id] = result.delve;
  await saveState(state);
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
 * @param {import("./model.mjs").MoveResult} result
 */
async function commitMove(result) {
  if (!result.ok) {
    warnReason(result.reason);
    return result;
  }
  const state = getState();
  state.delves[result.delve.id] = result.delve;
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
 * @returns {import("./model.mjs").Delve|null}
 */
function requireDelve() {
  const state = getState();
  const delve = state.delves[state.activeDelveId];
  if (!delve) {
    notify("warn", "GDDT.Warn.NoDelve");
    return null;
  }
  return delve;
}

/**
 * @param {string|undefined} reason
 */
function warnReason(reason) {
  const key = WARN[reason];
  if (key) notify("warn", key);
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
