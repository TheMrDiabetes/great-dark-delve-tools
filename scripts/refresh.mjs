/**
 * Re-render open windows after a sync.
 */

import { GmPanel } from "./apps/gm-panel.mjs";
import { PlayerView } from "./apps/player-view.mjs";
import { SupplyPrompt } from "./apps/supply-prompt.mjs";

export function refreshOpenViews() {
  try {
    GmPanel.refresh();
    PlayerView.refresh();
    SupplyPrompt.refresh();
  } catch (error) {
    console.error(error);
  }
}
