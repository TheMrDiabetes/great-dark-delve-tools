/**
 * Console hook for testers. Foundry does not need to be imported here
 * beyond the live game object, which exists by the time ready fires.
 */

import { MODULE_ID } from "./constants.mjs";
import { performMove, startDelve } from "./actions.mjs";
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
    advance: async () => {
      const result = await performMove(1);
      refreshOpenViews();
      return result;
    },
    retreat: async () => {
      const result = await performMove(-1);
      refreshOpenViews();
      return result;
    },
    requestSupply: async (amount) => {
      await openRequest(amount, getState().activeDelveId);
      refreshOpenViews();
    },
    getState: () => (game.user.isGM ? getState() : getPublic()),
  };
}
