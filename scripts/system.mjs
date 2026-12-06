/**
 * Reads coriolis-tgd through documents and the API it publishes on
 * `globalThis.coriolistgd`. Nothing from that package is imported or copied.
 *
 * Checked against hodpub/coriolis-tgd commit b63e28b (system 2.1.1):
 * - Hope: system.derivedAttributes.hope.value / .max
 *   (module/config/explorer.mjs, module/data/actors/actor-explorer.mjs)
 * - Supply item: Actor#getSupplyItem(), flag coriolis-tgd.isSupply,
 *   count at system.quantity and system.supplyCount
 *   (module/documents/actor.mjs, module/data/actors/actor-explorer.mjs)
 * - Crew total: system.recalculateSupplies() then system.totalSupply.
 *   Roles are system.roles UUIDs
 *   (module/data/actors/actor-crew.mjs, module/sheets/actor-crew-sheet.mjs)
 * - Blight armor: automation type rollArmorBlight, which opens
 *   coriolistgd.applications.cgdRollDialog
 *   (module/data/automations/roll-armor-blight-automation.mjs,
 *    module/applications/dialog/roller.mjs)
 * - The system's own roll stores the heart loss on roll.options.blight
 *   (module/helpers/rolls.mjs). The armor automation applies it. This
 *   module applies that same stored number only when the armor has no
 *   blight automation to call.
 */

import { BLIGHT_AUTOMATION, SYSTEM_ID } from "./constants.mjs";
import { orderByCharacter, planSupplyChange } from "./model.mjs";
import { notify } from "./ui.mjs";

/**
 * @param {string|null|undefined} uuid
 * @returns {Actor|null}
 */
export function actorFromUuid(uuid) {
  if (!uuid || typeof uuid !== "string") return null;
  try {
    const parsed = foundry.utils.parseUuid?.(uuid);
    if (parsed?.documentType === "Actor" && parsed.documentId) {
      return game.actors.get(parsed.documentId) ?? null;
    }
  } catch (error) {
    console.error(error);
  }
  const parts = uuid.split(".");
  return game.actors.get(parts[parts.length - 1]) ?? null;
}

/**
 * @returns {Actor[]}
 */
export function crewActors() {
  return game.actors.filter((actor) => actor.type === "crew");
}

/**
 * @returns {Actor[]}
 */
export function explorerActors() {
  return game.actors.filter((actor) => actor.type === "explorer");
}

/**
 * The crew the GM picked, or the only crew in the world.
 * @param {{ crewId?: string|null }} state
 * @returns {Actor|null}
 */
export function resolveCrew(state) {
  const crews = crewActors();
  const chosen = crews.find((actor) => actor.id === state?.crewId);
  if (chosen) return chosen;
  return crews.length === 1 ? crews[0] : null;
}

/**
 * Explorers assigned on the official crew sheet.
 * @param {Actor|null} crew
 * @returns {Actor[]}
 */
export function crewExplorers(crew) {
  const roles = crew?.system?.roles;
  if (!roles) return [];
  const found = [];
  const seen = new Set();
  for (const uuid of Object.values(roles)) {
    const actor = actorFromUuid(uuid);
    if (!actor || actor.type !== "explorer" || seen.has(actor.id)) continue;
    seen.add(actor.id);
    found.push(actor);
  }
  return found;
}

/**
 * Official supply count for one explorer.
 * @param {Actor} actor
 * @returns {number}
 */
export function explorerSupply(actor) {
  const derived = actor?.system?.supplyCount;
  if (Number.isFinite(derived)) return derived;
  const item = supplyItem(actor);
  return Number(item?.system?.quantity) || 0;
}

/**
 * @param {Actor|null} actor
 * @returns {Item|null}
 */
export function supplyItem(actor) {
  if (!actor) return null;
  if (typeof actor.getSupplyItem === "function") {
    const official = actor.getSupplyItem();
    if (official) return official;
  }
  return actor.items?.find((item) => item.getFlag?.(SYSTEM_ID, "isSupply")) ?? null;
}

/**
 * Live crew supply, using the system's own recalculation when it exists.
 * @param {Actor|null} crew
 * @returns {{ total: number, members: {id: string, name: string, supply: number}[] }}
 */
export function readCrewSupply(crew) {
  const members = crewExplorers(crew).map((actor) => ({
    id: actor.id,
    name: actor.name,
    supply: explorerSupply(actor),
  }));
  let total = members.reduce((sum, member) => sum + member.supply, 0);
  if (crew && typeof crew.system?.recalculateSupplies === "function") {
    try {
      crew.system.recalculateSupplies();
      const official = crew.system.totalSupply;
      if (Number.isFinite(official)) total = official;
    } catch (error) {
      console.error(`${SYSTEM_ID} supply total could not be read`, error);
    }
  }
  return { total, members };
}

/**
 * @param {{ crewId?: string|null }} state
 * @returns {number}
 */
export function crewSupplyTotal(state) {
  return readCrewSupply(resolveCrew(state)).total;
}

/**
 * @param {Actor|null} actor
 * @returns {{value: number, max: number}|null}
 */
export function readHope(actor) {
  const hope = actor?.system?.derivedAttributes?.hope;
  if (!hope) return null;
  return {
    value: Number(hope.value) || 0,
    max: Number(hope.max) || 0,
  };
}

/**
 * True when this user may change the actor. `isOwner` is the current user's
 * ownership, including a default of Owner for all players. For any other
 * user, fall back to testUserPermission and the ownership map.
 * @param {Actor|null|undefined} actor
 * @param {User} [user]
 * @returns {boolean}
 */
export function userOwnsActor(actor, user = game.user) {
  if (!actor || !user) return false;
  if (user.isGM) return true;
  if (user.id === game.user?.id && actor.isOwner === true) return true;
  const owner = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
  try {
    if (actor.testUserPermission?.(user, owner)) return true;
  } catch (error) {
    console.warn("great-dark-delve-tools | ownership check failed", error);
  }
  const ownership = actor.ownership ?? {};
  const specific = ownership[user.id];
  const level = specific ?? ownership.default ?? 0;
  return level >= owner;
}

export function explorersForUser(user = game.user) {
  const owned = explorerActors().filter((actor) => userOwnsActor(actor, user));
  return orderByCharacter(owned, user.character?.id ?? null);
}

/**
 * Connected player who should see this character's prompt.
 * Offline characters stay with the GM who started the move.
 * @param {Actor} actor
 * @returns {User|null}
 */
export function controllingPlayer(actor) {
  const players = game.users.filter((user) => user.active && !user.isGM);
  const owner = players.find((user) => userOwnsActor(actor, user));
  if (owner) return owner;
  return players.find((user) => user.character?.id === actor.id) ?? null;
}

/**
 * Plain description of the live Supply equipment item.
 * The sheet's dot track is not its own field: setSupply writes
 * `system.quantity` on the flagged equipment item, and supplyCount is
 * derived from that. Field names come from the item's data-model schema
 * when Foundry exposes it.
 * @param {Item|null} item
 * @returns {{ isSupply: boolean, type: string|null, quantity: unknown, fields: string[] }|null}
 */
export function describeSupplyItem(item) {
  if (!item) return null;
  const system = item.system ?? {};
  const schemaFields = system.schema?.fields;
  const fields = [];
  if (schemaFields && typeof schemaFields === "object") fields.push(...Object.keys(schemaFields));
  if (system.quantity !== undefined && !fields.includes("quantity")) fields.push("quantity");
  const flagged = typeof item.getFlag === "function"
    ? Boolean(item.getFlag(SYSTEM_ID, "isSupply"))
    : Boolean(item.flags?.[SYSTEM_ID]?.isSupply);
  return {
    isSupply: flagged,
    type: item.type ?? null,
    quantity: system.quantity,
    fields,
  };
}

/**
 * Remove `delta` from the official Supply equipment item. A negative delta refunds.
 * @param {Actor} actor
 * @param {number} delta
 * @returns {Promise<{ok: boolean, quantity: number, path?: string|null, reason?: string}>}
 */
export async function adjustSupply(actor, delta) {
  const item = supplyItem(actor);
  if (!item) return { ok: false, quantity: 0, reason: "no-item" };
  const described = describeSupplyItem(item) ?? { isSupply: false, quantity: undefined, fields: [] };
  described.isSupply = true;
  const plan = planSupplyChange(described, delta);
  if (!plan.ok) {
    if (plan.reason === "no-field") notify("warn", "GDDT.Supply.NoField", { name: actor.name });
    return { ok: false, quantity: plan.quantity, path: plan.path, reason: plan.reason };
  }
  await item.update(plan.update);
  return { ok: true, quantity: plan.quantity, path: plan.path };
}

/**
 * @param {Actor} actor
 * @returns {Item|null}
 */
export function equippedArmor(actor) {
  return actor?.items?.find((item) => item.type === "armor" && item.system?.equipped) ?? null;
}

/**
 * Open the official blight-armor roll.
 *
 * The character sheet does this by calling Item#automate(event, automationId)
 * for the armor automation whose type is "rollArmorBlight". That method is
 * on the item document the system registers. It opens cgdRollDialog, which
 * the system also publishes as coriolistgd.applications.cgdRollDialog.
 * This does not copy either implementation. If the armor has no such
 * automation, the published dialog class is constructed directly.
 *
 * @param {Actor} actor
 * @param {number} blightLevel
 * @returns {Promise<{ok: boolean, via?: string, reason?: string}>}
 */
export async function rollBlightArmor(actor, blightLevel) {
  const name = actor?.name ?? "";
  const level = Math.max(0, Math.floor(Number(blightLevel) || 0));
  try {
    const armor = equippedArmor(actor);
    if (!armor) return refuse(name, "no-armor", "GDDT.Blight.NoArmor", { name });
    const protection = Number(armor.system?.blightProtection) || 0;
    if (protection <= 0) return refuse(name, "no-protection", "GDDT.Blight.NoProtection", { name });
    if (typeof armor.system?.canRunAutomation === "function") {
      const failure = armor.system.canRunAutomation();
      if (failure) {
        const message = failure.message || game.i18n.format("GDDT.Blight.CannotRoll", { name });
        console.warn(`${MODULE_WARN} ${name}: armor refused the roll`, message);
        ui.notifications.error(message);
        return { ok: false, reason: "blocked" };
      }
    }

    const cancelPrefill = armBlightPrefill(level);
    const automation = findBlightAutomationEntry(armor);
    if (automation && typeof armor.automate === "function") {
      const result = await armor.automate(undefined, automation.id);
      if (result == null) {
        console.warn(`${MODULE_WARN} ${name}: Item#automate("${automation.id}") returned no message. The roll dialog was closed or the automation refused it.`);
      }
      return { ok: result != null, via: "item.automate" };
    }

    const RollDialog = findRollDialogClass();
    if (!RollDialog) {
      cancelPrefill();
      return refuse(name, "no-dialog", "GDDT.Blight.NoDialog", { name });
    }
    console.warn(`${MODULE_WARN} ${name}: armor has no rollArmorBlight automation. Opening coriolistgd.applications.cgdRollDialog directly.`);
    const helmet = Number(actor.system?.helmetBonus?.blightProtection) || 0;
    const dialog = new RollDialog({
      actor,
      item: {
        name: armor.name,
        type: "armor",
        system: {
          rollType: "blightProtection",
          bonus: protection + helmet,
        },
      },
      hideAttribute: true,
      maxPush: 0,
    });
    dialog.blightLevel = level;
    const message = await dialog.wait();
    if (message) await applyHeartFromSystemRoll(actor, message);
    else console.warn(`${MODULE_WARN} ${name}: roll dialog closed without a message.`);
    return { ok: Boolean(message), via: "cgdRollDialog" };
  } catch (error) {
    console.warn(`${MODULE_WARN} ${name}: blight roll threw`, error);
    notify("error", "GDDT.Blight.Failed", { name });
    return { ok: false, reason: "error" };
  }
}

const MODULE_WARN = "great-dark-delve-tools |";

/**
 * @param {string} name
 * @param {string} reason
 * @param {string} key
 * @param {Record<string, string>} data
 */
function refuse(name, reason, key, data) {
  console.warn(`${MODULE_WARN} ${name}: ${reason}`);
  notify("warn", key, data);
  return { ok: false, reason };
}

/**
 * @param {Item} armor
 * @returns {{ id: string }|null}
 */
function findBlightAutomationEntry(armor) {
  const automations = armor.system?.automations;
  if (!automations) return null;
  for (const [id, entry] of Object.entries(automations)) {
    if (entry?.type === BLIGHT_AUTOMATION) return { id };
  }
  return null;
}

/**
 * The system publishes its roll dialog on globalThis.coriolistgd.
 * Probe that object only. Do not import the system.
 * @returns {Function|null}
 */
function findRollDialogClass() {
  const published = globalThis.coriolistgd?.applications ?? {};
  const candidates = [published.cgdRollDialog, published.RollDialog];
  return candidates.find((value) => typeof value === "function") ?? null;
}

/**
 * The blight dialog starts its level at 0 and does not take a starting
 * value. After it renders, write the level the crew just crossed into the
 * field the system already draws. Submitting that field is what stores
 * roll.options.blightLevel inside the system.
 * @param {number} level
 */
function armBlightPrefill(level) {
  let done = false;
  const apply = (app, root) => {
    if (done) return false;
    const input = root?.querySelector?.("input[name='blightLevel']");
    if (!input) return false;
    done = true;
    if (app) app.blightLevel = level;
    input.value = String(level);
    observer.disconnect();
    return true;
  };

  const onRender = (app, element) => {
    if (done) return;
    if (app && app.isBlightProtection === false) {
      Hooks.once("rendercgdRollDialog", onRender);
      return;
    }
    const root = element instanceof HTMLElement ? element : app?.element;
    apply(app, root ?? app?.element);
  };

  const observer = new MutationObserver(() => {
    const input = document.querySelector(".roll-application input[name='blightLevel']");
    if (!input) return;
    const app = findOpenBlightDialog();
    apply(app, input.closest(".application") ?? app?.element);
  });

  Hooks.once("rendercgdRollDialog", onRender);
  observer.observe(document.body, { childList: true, subtree: true });
  const timer = setTimeout(() => observer.disconnect(), 5000);
  return () => {
    done = true;
    Hooks.off("rendercgdRollDialog", onRender);
    observer.disconnect();
    clearTimeout(timer);
  };
}

/**
 * @returns {object|null}
 */
function findOpenBlightDialog() {
  const instances = foundry.applications?.instances;
  if (!instances) return null;
  for (const app of instances.values()) {
    if (app?.isBlightProtection) return app;
  }
  return null;
}

/**
 * Heart loss for the fallback dialog. The number is roll.options.blight,
 * which helpers/rolls.mjs already set to blight level minus successes.
 * The armor automation does this itself, so this runs only on the fallback.
 * @param {Actor} actor
 * @param {ChatMessage} message
 */
async function applyHeartFromSystemRoll(actor, message) {
  const damage = Number(message?.rolls?.[0]?.options?.blight) || 0;
  const heart = actor.system?.derivedAttributes?.heart;
  if (damage <= 0 || !heart) return;
  try {
    await actor.update({
      "system.derivedAttributes.heart.value": Math.max(0, (Number(heart.value) || 0) - damage),
    });
  } catch (error) {
    console.error(error);
    notify("error", "GDDT.Blight.HeartFailed", { name: actor.name });
  }
}
