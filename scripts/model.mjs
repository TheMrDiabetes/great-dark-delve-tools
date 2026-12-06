/**
 * Delve, reveal, and supply-claim rules owned by this module.
 *
 * coriolis-tgd does not store delves, zones, or group supply requests.
 * Everything in this file is plain data. Foundry and the game system stay
 * outside it so the rules can be tested without a running world.
 *
 * No Free League table is encoded here. Blight levels, depth, and names are
 * whatever the GM typed in.
 */

/** Safety cap so a mistyped depth cannot freeze the panel. Not a rules value. */
export const MAX_DEPTH = 100;

/**
 * @param {number} value
 * @returns {number}
 */
export function clampDepth(value) {
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(MAX_DEPTH, Math.max(1, parsed));
}

/**
 * @param {number} index
 * @returns {DelveZone}
 */
export function blankZone(index) {
  return {
    id: `zone-${index}`,
    label: "",
    blight: null,
    explored: false,
    revealed: false,
    blightRevealed: false,
  };
}

/**
 * @param {unknown} raw
 * @param {number} index
 * @returns {DelveZone}
 */
export function normalizeZone(raw, index) {
  const source = raw && typeof raw === "object" ? raw : {};
  const blight = readBlight(source.blight);
  return {
    id: String(source.id || `zone-${index}`),
    label: String(source.label ?? ""),
    blight,
    explored: flagOn(source.explored),
    revealed: flagOn(source.revealed),
    blightRevealed: flagOn(source.blightRevealed),
  };
}

/**
 * @param {unknown} raw
 * @returns {Delve|null}
 */
export function normalizeDelve(raw) {
  if (!raw || typeof raw !== "object") return null;
  const source = /** @type {Record<string, unknown>} */ (raw);
  const incoming = Array.isArray(source.zones) ? source.zones : [];
  const depth = clampDepth(source.depth ?? incoming.length ?? 1);
  const zones = incoming.slice(0, depth).map((zone, index) => normalizeZone(zone, index));
  while (zones.length < depth) zones.push(blankZone(zones.length));
  const marker = clampIndex(source.marker, zones.length);
  return {
    id: String(source.id ?? ""),
    name: String(source.name ?? "").trim(),
    delveClass: String(source.delveClass ?? "").trim(),
    depth,
    marker,
    zones,
    party: Array.isArray(source.party) ? source.party.map((id) => String(id)) : [],
  };
}

/**
 * @param {unknown} raw
 * @returns {SupplyClaim|null}
 */
export function normalizeClaim(raw) {
  if (!raw || typeof raw !== "object") return null;
  const source = /** @type {Record<string, unknown>} */ (raw);
  if (!source.actorId) return null;
  const offered = nonNegativeInt(source.offered);
  const spent = nonNegativeInt(source.spent);
  return {
    actorId: String(source.actorId),
    userId: source.userId ? String(source.userId) : "",
    actorName: String(source.actorName ?? ""),
    offered,
    spent,
    shortfall: Math.max(0, offered - spent),
    manual: Boolean(source.manual),
  };
}

/**
 * @param {unknown} raw
 * @returns {SupplyRequest|null}
 */
export function normalizeRequest(raw) {
  if (!raw || typeof raw !== "object") return null;
  const source = /** @type {Record<string, unknown>} */ (raw);
  if (!source.id) return null;
  const claims = Array.isArray(source.claims)
    ? source.claims.map(normalizeClaim).filter(Boolean)
    : [];
  return {
    id: String(source.id),
    delveId: source.delveId ? String(source.delveId) : null,
    requested: nonNegativeInt(source.requested),
    holders: Math.max(0, nonNegativeInt(source.holders)),
    status: source.status === "closed" ? "closed" : "open",
    claims,
  };
}

/**
 * @param {unknown} raw
 * @returns {ModuleState}
 */
export function normalizeState(raw) {
  const source = raw && typeof raw === "object" ? /** @type {Record<string, unknown>} */ (raw) : {};
  const delves = {};
  if (source.delves && typeof source.delves === "object") {
    for (const [key, value] of Object.entries(source.delves)) {
      const delve = normalizeDelve(value);
      if (!delve) continue;
      if (!delve.id) delve.id = String(key);
      delves[delve.id] = delve;
    }
  }
  const activeDelveId = typeof source.activeDelveId === "string" ? source.activeDelveId : null;
  return {
    delves,
    activeDelveId: activeDelveId && delves[activeDelveId] ? activeDelveId : null,
    crewId: typeof source.crewId === "string" && source.crewId ? source.crewId : null,
    supplyRequest: normalizeRequest(source.supplyRequest),
  };
}

/**
 * @param {{ name?: string, delveClass?: string, depth?: number, party?: string[] }} input
 * @param {() => string} createId
 * @returns {Delve}
 */
export function createDelve(input, createId) {
  const depth = clampDepth(input?.depth);
  const zones = [];
  for (let index = 0; index < depth; index += 1) {
    const zone = blankZone(index);
    zone.id = createId();
    zone.explored = index === 0;
    zones.push(zone);
  }
  return normalizeDelve({
    id: createId(),
    name: input?.name,
    delveClass: input?.delveClass,
    depth,
    marker: 0,
    zones,
    party: input?.party ?? [],
  });
}

/**
 * @param {Delve} delve
 * @param {number} depth
 * @returns {Delve}
 */
export function resizeDepth(delve, depth) {
  const count = clampDepth(depth);
  const zones = delve.zones.map((zone) => ({ ...zone }));
  while (zones.length < count) {
    zones.push(blankZone(zones.length));
  }
  return {
    ...delve,
    depth: count,
    marker: Math.min(delve.marker, count - 1),
    zones: zones.slice(0, count),
  };
}

/**
 * Flip one GM flag on a single zone. Other zones are left alone.
 * @param {Delve} delve
 * @param {number} index
 * @param {"explored"|"revealed"|"blightRevealed"} flag
 * @returns {Delve}
 */
export function toggleZoneFlag(delve, index, flag) {
  const allowed = ["explored", "revealed", "blightRevealed"];
  if (!allowed.includes(flag)) return delve;
  const zones = delve.zones.map((zone, zoneIndex) => (
    zoneIndex === index ? { ...zone, [flag]: !flagOn(zone[flag]) } : { ...zone }
  ));
  return { ...delve, zones };
}

/**
 * Which arrival sentence a move should use. Retreat is not "the next stretch".
 * @param {number} direction
 * @param {string} [label]
 * @returns {"forward"|"forward-named"|"back"|"back-named"}
 */
export function arrivalPhrase(direction, label) {
  const named = Boolean(String(label ?? "").trim());
  if (direction < 0) return named ? "back-named" : "back";
  return named ? "forward-named" : "forward";
}

/**
 * A stored flag is on only for real yes values. The strings "false" and "off"
 * are not on. Checkbox values such as "on" are on.
 * @param {unknown} value
 * @returns {boolean}
 */
/**
 * How much one explorer should be offered by default: an even slice of what
 * is still short, and never more than they currently hold.
 * @param {{ requested?: number, groupSpent?: number, holders?: number, held?: number }} input
 * @returns {number}
 */
export function fairRemainingShare(input = {}) {
  const stillShort = Math.max(0, nonNegativeInt(input.requested) - nonNegativeInt(input.groupSpent));
  const people = Math.max(1, nonNegativeInt(input.holders) || 1);
  const share = Math.ceil(stillShort / people);
  return Math.min(nonNegativeInt(input.held), share);
}

/**
 * The assigned character is listed first. Everyone else stays in name order.
 * @param {{ id: string, name?: string }[]} entries
 * @param {string|null|undefined} characterId
 */
export function orderByCharacter(entries, characterId) {
  return [...entries].sort((a, b) => {
    if (a.id === characterId) return -1;
    if (b.id === characterId) return 1;
    return String(a.name ?? "").localeCompare(String(b.name ?? ""));
  });
}

export function flagOn(value) {
  if (value === true || value === 1) return true;
  if (typeof value === "string") {
    const text = value.trim().toLowerCase();
    return text === "true" || text === "on" || text === "yes";
  }
  return false;
}

/**
 * Move the marker one step. Ground the crew enters is marked explored.
 * Blight is the highest number the GM entered on crossed zones. Blank
 * entries are reported as missing and are not treated as zero.
 *
 * @param {Delve} delve
 * @param {number} direction  Positive advances, negative retreats.
 * @returns {MoveResult}
 */
export function moveDelve(delve, direction) {
  const step = direction < 0 ? -1 : 1;
  const to = delve.marker + step;
  if (to < 0 || to >= delve.zones.length) {
    return { ok: false, reason: step > 0 ? "end" : "start" };
  }
  const crossed = [];
  for (let index = delve.marker + step; step > 0 ? index <= to : index >= to; index += step) {
    crossed.push(index);
  }
  const zones = delve.zones.map((zone, index) => (
    crossed.includes(index) ? { ...zone, explored: true } : { ...zone }
  ));
  const summary = blightSummary(zones, crossed);
  return {
    ok: true,
    direction: step,
    from: delve.marker,
    to,
    crossed,
    blight: summary.blight,
    blightMissing: summary.blightMissing,
    delve: { ...delve, marker: to, zones },
  };
}

/**
 * @param {DelveZone[]} zones
 * @param {number[]} indexes
 * @returns {{ blight: number, blightMissing: boolean }}
 */
export function blightSummary(zones, indexes) {
  let blight = 0;
  let blightMissing = false;
  for (const index of indexes) {
    const value = zones[index]?.blight;
    if (value == null) {
      blightMissing = true;
      continue;
    }
    if (value > blight) blight = value;
  }
  return { blight, blightMissing };
}

/**
 * What a player is allowed to see. Unexplored, unrevealed zones are omitted,
 * including their blight. The crew's current zone is always included, but
 * its blight stays hidden until that zone is explored or the GM reveals it.
 *
 * @param {Delve|null|undefined} delve
 * @returns {PublicDelve|null}
 */
export function projectDelve(delve) {
  if (!delve) return null;
  const zones = [];
  delve.zones.forEach((zone, index) => {
    const identified = Boolean(zone.explored || zone.revealed);
    const current = index === delve.marker;
    if (!identified && !current) return;
    const blightKnown = Boolean(zone.explored || zone.blightRevealed);
    zones.push({
      step: zones.length + 1,
      current,
      explored: Boolean(zone.explored),
      identified,
      label: identified ? zone.label : "",
      blightKnown,
      blight: blightKnown ? zone.blight : null,
    });
  });
  return {
    id: delve.id,
    name: delve.name,
    delveClass: delve.delveClass,
    zones,
  };
}

/**
 * World-readable copy of module state. Secret zone fields must not survive.
 *
 * @param {ModuleState} state
 * @param {number} supplyTotal
 * @returns {PublicState}
 */
export function projectState(state, supplyTotal = 0) {
  const delves = {};
  for (const delve of Object.values(state.delves ?? {})) {
    if (!delve?.id) continue;
    delves[delve.id] = projectDelve(delve);
  }
  const request = state.supplyRequest;
  return {
    activeDelveId: state.activeDelveId && delves[state.activeDelveId] ? state.activeDelveId : null,
    crewId: state.crewId ?? null,
    supplyTotal: nonNegativeInt(supplyTotal),
    delves,
    supplyRequest: request ? {
      id: request.id,
      delveId: request.delveId ?? null,
      requested: request.requested,
      holders: Math.max(0, nonNegativeInt(request.holders)),
      status: request.status,
      claims: request.claims.map((claim) => ({
        actorId: claim.actorId,
        actorName: claim.actorName,
        offered: claim.offered,
        spent: claim.spent,
        shortfall: claim.shortfall,
      })),
    } : null,
  };
}

/**
 * Replace one character's contribution. `delta` is how much to remove from
 * their Supply item (negative refunds). The player cannot spend more than
 * they currently have plus what this request already took.
 *
 * @param {ClaimInput} input
 * @returns {ClaimResult}
 */
export function applyClaim(input) {
  const offered = nonNegativeInt(input.offered);
  const available = nonNegativeInt(input.available);
  const previous = (input.claims ?? []).find((claim) => claim.actorId === input.actorId);
  const already = previous?.spent ?? 0;
  const spent = Math.min(offered, available + already);
  const delta = spent - already;
  const claims = (input.claims ?? []).filter((claim) => claim.actorId !== input.actorId);
  claims.push({
    actorId: input.actorId,
    userId: input.userId ? String(input.userId) : "",
    actorName: String(input.actorName ?? ""),
    offered,
    spent,
    shortfall: offered - spent,
    manual: Boolean(input.manual),
  });
  const groupSpent = claims.reduce((sum, claim) => sum + claim.spent, 0);
  const requested = nonNegativeInt(input.requested);
  return {
    claims,
    spent,
    delta,
    personalShortfall: offered - spent,
    groupSpent,
    groupShortfall: Math.max(0, requested - groupSpent),
  };
}

/**
 * Where a supply spend is stored.
 *
 * coriolis-tgd has no Supply item type. Each explorer owns an equipment
 * item flagged as supply, and the sheet's dot track writes that item's
 * quantity. `supplyCount` on the actor is derived from it, so writing the
 * derived value would be overwritten on the next refresh. This accepts a
 * plain description of the live item (its flag and its real fields) and
 * returns the update path only when that model actually has quantity.
 *
 * @param {{ isSupply?: boolean, quantity?: unknown, fields?: string[] }|null|undefined} item
 * @returns {"system.quantity"|null}
 */
export function supplyQuantityPath(item) {
  if (!item?.isSupply) return null;
  const fields = Array.isArray(item.fields) ? item.fields : [];
  const hasField = fields.includes("quantity");
  const hasValue = item.quantity !== undefined && item.quantity !== null && Number.isFinite(Number(item.quantity));
  if (!hasField && !hasValue) return null;
  return "system.quantity";
}

/**
 * @param {{ isSupply?: boolean, quantity?: unknown, fields?: string[] }|null|undefined} item
 * @param {number} delta Positive spends, negative refunds.
 * @returns {{ ok: true, path: "system.quantity", quantity: number, update: { "system.quantity": number } }|{ ok: false, reason: string, quantity: number, path: string|null }}
 */
export function planSupplyChange(item, delta) {
  const path = supplyQuantityPath(item);
  const current = Math.max(0, Math.floor(Number(item?.quantity) || 0));
  if (!path) return { ok: false, reason: "no-field", quantity: current, path: null };
  const change = Math.trunc(Number(delta) || 0);
  const next = current - change;
  if (next < 0) return { ok: false, reason: "short", quantity: current, path };
  return { ok: true, path, quantity: next, update: { [path]: next } };
}

/**
 * @param {unknown} value
 * @returns {number|null}
 */
export function readBlight(value) {
  if (value == null || value === "") return null;
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function nonNegativeInt(value) {
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

/**
 * @param {unknown} value
 * @param {number} length
 * @returns {number}
 */
function clampIndex(value, length) {
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed) || length <= 0) return 0;
  return Math.min(length - 1, Math.max(0, parsed));
}

/**
 * @typedef {object} DelveZone
 * @property {string} id
 * @property {string} label
 * @property {number|null} blight
 * @property {boolean} explored
 * @property {boolean} revealed
 * @property {boolean} blightRevealed
 */

/**
 * @typedef {object} Delve
 * @property {string} id
 * @property {string} name
 * @property {string} delveClass
 * @property {number} depth
 * @property {number} marker
 * @property {DelveZone[]} zones
 * @property {string[]} party
 */

/**
 * @typedef {object} SupplyClaim
 * @property {string} actorId
 * @property {string} userId
 * @property {string} actorName
 * @property {number} offered
 * @property {number} spent
 * @property {number} shortfall
 * @property {boolean} manual
 */

/**
 * @typedef {object} SupplyRequest
 * @property {string} id
 * @property {string|null} delveId
 * @property {number} requested
 * @property {"open"|"closed"} status
 * @property {SupplyClaim[]} claims
 */

/**
 * @typedef {object} ModuleState
 * @property {Record<string, Delve>} delves
 * @property {string|null} activeDelveId
 * @property {string|null} crewId
 * @property {SupplyRequest|null} supplyRequest
 */

/**
 * @typedef {object} PublicZone
 * @property {number} step
 * @property {boolean} current
 * @property {boolean} explored
 * @property {boolean} identified
 * @property {string} label
 * @property {boolean} blightKnown
 * @property {number|null} blight
 */

/**
 * @typedef {object} PublicDelve
 * @property {string} id
 * @property {string} name
 * @property {string} delveClass
 * @property {PublicZone[]} zones
 */

/**
 * @typedef {object} PublicState
 * @property {string|null} activeDelveId
 * @property {string|null} crewId
 * @property {number} supplyTotal
 * @property {Record<string, PublicDelve>} delves
 * @property {object|null} supplyRequest
 */

/**
 * @typedef {object} ClaimInput
 * @property {string} actorId
 * @property {string} [userId]
 * @property {string} [actorName]
 * @property {number} offered
 * @property {number} available
 * @property {number} requested
 * @property {boolean} [manual]
 * @property {SupplyClaim[]} [claims]
 */

/**
 * @typedef {object} ClaimResult
 * @property {SupplyClaim[]} claims
 * @property {number} spent
 * @property {number} delta
 * @property {number} personalShortfall
 * @property {number} groupSpent
 * @property {number} groupShortfall
 */

/**
 * @typedef {object} MoveSuccess
 * @property {true} ok
 * @property {number} direction
 * @property {number} from
 * @property {number} to
 * @property {number[]} crossed
 * @property {number} blight
 * @property {boolean} blightMissing
 * @property {Delve} delve
 */

/**
 * @typedef {object} MoveFailure
 * @property {false} ok
 * @property {"start"|"end"} reason
 */

/**
 * @typedef {MoveSuccess|MoveFailure} MoveResult
 */
