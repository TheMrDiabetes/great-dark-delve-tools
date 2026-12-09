/**
 * Console hook for testers. Foundry does not need to be imported here
 * beyond the live game object, which exists by the time ready fires.
 */

import { MODULE_ID } from "./constants.mjs";
import { changeDelve, performBack, performMove, performMoveTo, startDelve } from "./actions.mjs";
import { addZone, connectZones, disconnectZones, removeZone } from "./model.mjs";
import { refreshOpenViews } from "./refresh.mjs";
import { getPublic, getState } from "./state.mjs";
import { openRequest } from "./supply.mjs";

export function installApi() {
  const mod = game.modules.get(MODULE_ID);
  if (!mod) return;
  mod.api = {
    startDelve: async (input) => {
      const delve = await startDelve(input);
      refreshOpenViews();
      return delve;
    },
    advance: async () => finish(performMove(1)),
    retreat: async () => finish(performBack()),
    back: async () => finish(performBack()),
    moveTo: async (target) => finish(performMoveTo(target)),
    jumpTo: async (target) => finish(performMoveTo(target, { jump: true })),
    addZone: async (position) => finish(changeDelve((delve) => (
      addZone(delve, position, () => foundry.utils.randomID())
    ))),
    removeZone: async (target) => finish(changeDelve((delve) => removeZone(delve, target))),
    connect: async (a, b) => finish(changeDelve((delve) => connectZones(delve, a, b))),
    disconnect: async (a, b) => finish(changeDelve((delve) => disconnectZones(delve, a, b))),
    requestSupply: async (amount) => {
      await openRequest(amount, getState().activeDelveId);
      refreshOpenViews();
    },
    getState: () => (game.user.isGM ? getState() : getPublic()),
  };
}

/**
 * @param {Promise<unknown>} pending
 */
async function finish(pending) {
  const result = await pending;
  refreshOpenViews();
  return result;
}
