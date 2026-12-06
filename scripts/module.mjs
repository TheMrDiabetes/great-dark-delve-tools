/**
 * Great Dark Delve Tools
 * Copyright 2026 Andrew Wilson. MIT License.
 *
 * Unofficial companion for the coriolis-tgd system. It reads that system's
 * actors and items and calls its published roll dialog. It does not embed
 * Free League text or any file from the system package.
 */

import { installApi } from "./api.mjs";
import { GmPanel } from "./apps/gm-panel.mjs";
import { PlayerView } from "./apps/player-view.mjs";
import { registerChatRolls } from "./chat.mjs";
import { JOURNAL_ROLE, MODULE_ID, SYSTEM_ID } from "./constants.mjs";
import { refreshOpenViews } from "./refresh.mjs";
import { registerSocket } from "./sockets.mjs";
import { ensureStore, onPublicChange, publishSupplyTotal, registerSettings, republish } from "./state.mjs";
import { notify } from "./ui.mjs";

Hooks.once("init", () => {
  registerSettings();
  Hooks.on("getSceneControlButtons", (controls) => {
    const tokens = Array.isArray(controls)
      ? controls.find((entry) => entry?.name === "tokens" || entry?.name === "token")
      : controls?.tokens ?? controls?.token;
    if (!tokens?.tools) return;
    tokens.tools["gddt-open"] = {
      name: "gddt-open",
      title: "GDDT.Controls.Open",
      icon: "fa-solid fa-route",
      order: Object.keys(tokens.tools).length,
      button: true,
      onChange: () => {
        if (game.user.isGM) GmPanel.open();
        else PlayerView.open();
      },
    };
  });
});

Hooks.once("ready", async () => {
  if (game.system.id !== SYSTEM_ID) notify("warn", "GDDT.Warn.SystemMissing");
  registerSocket();
  registerChatRolls();
  installApi();
  onPublicChange(refreshOpenViews);
  watchDocuments();
  if (!game.user.isGM) return;
  try {
    await ensureStore();
    await republish();
  } catch (error) {
    console.error(error);
    notify("error", "GDDT.Warn.StoreFailed");
  }
});

/**
 * Hope and supply are derived on the official actors, so any edit to those
 * documents refreshes the open windows. The GM also republishes the crew
 * total players are allowed to see.
 */
function watchDocuments() {
  const relevantActor = (actor) => actor?.type === "explorer" || actor?.type === "crew";
  const onActor = (actor) => {
    if (!relevantActor(actor)) return;
    refreshOpenViews();
    if (game.user.isGM) publishSupplyTotal().catch((error) => console.error(error));
  };
  const onItem = (item) => {
    const actor = item?.parent ?? item?.actor;
    if (!relevantActor(actor) && item?.type !== "equipment" && item?.type !== "armor") return;
    refreshOpenViews();
    if (game.user.isGM) publishSupplyTotal().catch((error) => console.error(error));
  };

  for (const hook of ["updateActor", "createActor", "deleteActor"]) Hooks.on(hook, onActor);
  for (const hook of ["updateItem", "createItem", "deleteItem"]) Hooks.on(hook, onItem);
  Hooks.on("updateJournalEntry", (entry) => {
    if (!game.user.isGM) return;
    if (entry.getFlag(MODULE_ID, "role") !== JOURNAL_ROLE) return;
    GmPanel.refresh();
  });
}
