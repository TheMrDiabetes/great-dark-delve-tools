/**
 * After a move, ask each party character to roll blight armor at the
 * highest blight level the crew just crossed. The roll itself is the
 * official coriolis-tgd dialog.
 */

import { SOCKET } from "./constants.mjs";
import { controllingPlayer, rollBlightArmor } from "./system.mjs";
import { notify, textBlock } from "./ui.mjs";

/** @type {Array<() => Promise<void>>} */
const jobs = [];
let draining = false;

/**
 * @param {() => Promise<void>} job
 */
export function enqueuePrompt(job) {
  jobs.push(job);
  drain();
}

async function drain() {
  if (draining) return;
  draining = true;
  try {
    while (jobs.length) {
      const job = jobs.shift();
      try {
        await job();
      } catch (error) {
        console.error(error);
      }
    }
  } finally {
    draining = false;
  }
}

/**
 * One Yes/No dialog for an online player who owns the explorer.
 * The GM is not given that dialog. They use the chat card button, which
 * can roll for any explorer.
 * @param {import("./model.mjs").Delve} delve
 * @param {number} blightLevel
 */
export function promptParty(delve, blightLevel) {
  const actors = (delve.party ?? [])
    .map((id) => game.actors.get(id))
    .filter(Boolean);
  if (!actors.length) {
    notify("warn", "GDDT.Warn.NoParty");
    return;
  }
  for (const actor of actors) {
    const player = controllingPlayer(actor);
    if (!player || player.isGM) continue;
    game.socket.emit(SOCKET, {
      action: "blight-prompt",
      userId: player.id,
      actorId: actor.id,
      blightLevel,
      delveName: delve.name,
    });
  }
}

/**
 * @param {string} actorId
 * @param {number} blightLevel
 * @param {string} [delveName]
 */
export async function promptLocal(actorId, blightLevel, delveName) {
  const actor = game.actors.get(actorId);
  if (!actor) return;
  const level = Math.max(0, Math.floor(Number(blightLevel) || 0));
  if (level <= 0) return;
  const yes = await foundry.applications.api.DialogV2.confirm({
    window: { title: game.i18n.format("GDDT.Blight.Title", { name: actor.name }) },
    content: textBlock(game.i18n.format("GDDT.Blight.Confirm", {
      name: actor.name,
      level,
      delve: delveName || game.i18n.localize("GDDT.GM.Unnamed"),
    })),
    rejectClose: false,
    modal: true,
  });
  if (!yes) {
    notify("info", "GDDT.Blight.Skipped", { name: actor.name });
    return;
  }
  // Let the confirm dialog finish closing. Opening the roll in the same
  // turn lets the modal teardown dismiss it, which looks like Yes did nothing.
  await new Promise((resolve) => setTimeout(resolve, 50));
  await rollBlightArmor(actor, level);
}
