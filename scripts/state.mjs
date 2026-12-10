/**
 * Full delve state stays on a journal the players do not own.
 * A world setting carries only the projected, player-safe copy.
 * Foundry syncs the journal flag to other GMs and the setting to everyone.
 */

import {
  JOURNAL_ROLE,
  MODULE_ID,
  SETTING_GM_POSITION,
  SETTING_PLAYER_POSITION,
  SETTING_PUBLIC,
} from "./constants.mjs";
import { crewSupplyTotal } from "./system.mjs";
import { normalizeState, projectState } from "./model.mjs";

/** @type {Set<() => void>} */
const listeners = new Set();

/**
 * @param {() => void} listener
 */
export function onPublicChange(listener) {
  listeners.add(listener);
}

/**
 * Registered from the init hook. `config: false` keeps this out of the
 * settings menu; the panel is the editor.
 */
export function registerSettings() {
  game.settings.register(MODULE_ID, SETTING_PUBLIC, {
    scope: "world",
    config: false,
    type: Object,
    default: emptyPublic(),
    onChange: () => {
      for (const listener of listeners) listener();
    },
  });
  for (const key of [SETTING_GM_POSITION, SETTING_PLAYER_POSITION]) {
    game.settings.register(MODULE_ID, key, {
      scope: "client",
      config: false,
      type: Object,
      default: {},
    });
  }
}

/**
 * @returns {import("./model.mjs").ModuleState}
 */
export function getState() {
  if (!game.user.isGM) return normalizeState(null);
  return normalizeState(readStored(findStore()));
}

/**
 * @returns {import("./model.mjs").PublicState}
 */
export function getPublic() {
  const stored = game.settings.get(MODULE_ID, SETTING_PUBLIC);
  const base = emptyPublic();
  if (!stored || typeof stored !== "object") return base;
  return {
    ...base,
    ...stored,
    delves: stored.delves && typeof stored.delves === "object" ? stored.delves : {},
    supplyTotal: Math.max(0, Math.floor(Number(stored.supplyTotal) || 0)),
  };
}

/**
 * @param {import("./model.mjs").ModuleState} state
 * @returns {Promise<import("./model.mjs").ModuleState>}
 */
export async function saveState(state) {
  if (!game.user.isGM) return getState();
  const clean = normalizeState(state);
  const entry = await ensureStore();
  // Stored as text so Foundry's object-flag merge cannot leave deleted
  // zones or delves behind.
  await entry.setFlag(MODULE_ID, "state", JSON.stringify(clean));
  await writePublic(projectState(clean, crewSupplyTotal(clean)));
  return clean;
}

/**
 * Refresh the published supply total without rewriting the delve.
 */
export async function publishSupplyTotal() {
  if (!game.user.isGM) return;
  const total = crewSupplyTotal(getState());
  const current = getPublic();
  if (current.supplyTotal === total) return;
  current.supplyTotal = total;
  await writePublic(current);
}

/**
 * Make sure the player-safe copy matches the journal after a reload.
 */
export async function republish() {
  if (!game.user.isGM) return;
  const state = getState();
  await writePublic(projectState(state, crewSupplyTotal(state)));
}

/**
 * @param {object} pub
 */
async function writePublic(pub) {
  await game.settings.set(MODULE_ID, SETTING_PUBLIC, pub);
}

/**
 * @param {JournalEntry|null|undefined} entry
 * @returns {object|null}
 */
function readStored(entry) {
  const raw = entry?.getFlag(MODULE_ID, "state");
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch (error) {
      console.error(`${MODULE_ID} | saved delve data could not be read`, error);
      return null;
    }
  }
  return raw;
}

/**
 * @returns {JournalEntry|null}
 */
export function findStore() {
  return game.journal.find((entry) => entry.getFlag(MODULE_ID, "role") === JOURNAL_ROLE) ?? null;
}

/**
 * @returns {Promise<JournalEntry>}
 */
export async function ensureStore() {
  const existing = findStore();
  if (existing) return existing;
  const ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };
  const flags = { [MODULE_ID]: { role: JOURNAL_ROLE } };
  const name = game.i18n.localize("GDDT.Journal.Name");
  try {
    const format = CONST.JOURNAL_ENTRY_PAGE_FORMATS?.MARKDOWN ?? 2;
    return await JournalEntry.create({
      name,
      ownership,
      flags,
      pages: [{
        name: game.i18n.localize("GDDT.Journal.Page"),
        type: "text",
        text: {
          markdown: game.i18n.localize("GDDT.Journal.Body"),
          format,
        },
      }],
    });
  } catch (error) {
    console.error(`${MODULE_ID} | journal page was skipped`, error);
    return JournalEntry.create({ name, ownership, flags });
  }
}

/**
 * @returns {import("./model.mjs").PublicState}
 */
function emptyPublic() {
  return {
    activeDelveId: null,
    crewId: null,
    supplyTotal: 0,
    delves: {},
    supplyRequest: null,
  };
}
