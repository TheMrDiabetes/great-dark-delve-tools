/**
 * Delve, reveal, and supply-claim rules owned by this module.
 *
 * coriolis-tgd does not store delves, zones, or group supply requests.
 * Everything in this file is plain data. Foundry and the game system stay
 * outside it so the rules can be tested without a running world.
 *
 * A delve is a grid of zones. Each zone has a column and a row, and a list
 * of the zones it connects to. Columns are letters (A, B, …) and rows are
 * numbers. Those are coordinates only. Nothing from a published map is
 * stored here.
 *
 * A delve saved by 0.1.0 has no coordinates. Loading one lays its zones
 * down a single column, each connected to the next, and keeps the marker,
 * labels, blight, and reveal flags.
 *
 * No Free League table is encoded here. Blight levels, depth, and names are
 * whatever the GM typed in.
 */

/** Safety cap so a mistyped depth cannot freeze the panel. Not a rules value. */
export const MAX_DEPTH = 100;

/** Largest column or row a saved coordinate is allowed to keep. */
const MAX_COORD = 200;

/** Pixel size of one map cell. The stylesheet uses the same number. */
export const GRID_CELL = 46;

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
 * Column 0 is A, 25 is Z, 26 is AA.
 * @param {number} col
 * @returns {string}
 */
export function columnLabel(col) {
  let n = Math.max(0, Math.floor(Number(col) || 0));
  let label = "";
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

/**
 * @param {number} col
 * @param {number} row
 * @returns {string}
 */
export function formatCoord(col, row) {
  const line = Math.max(1, Math.floor(Number(row) || 1));
  return `${columnLabel(col)}${line}`;
}

/**
 * @param {unknown} value
 * @returns {{ col: number, row: number }|null}
 */
export function parseCoord(value) {
  const match = String(value ?? "").trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!match) return null;
  let col = 0;
  for (const char of match[1]) col = col * 26 + (char.charCodeAt(0) - 64);
  col -= 1;
  const row = Math.floor(Number(match[2]));
  if (col < 0 || row < 1 || col > MAX_COORD || row > MAX_COORD) return null;
  return { col, row };
}

/**
 * Orthogonal neighbors share a side. A diagonal is not a neighbor.
 * @param {{ col?: number, row?: number }|null|undefined} a
 * @param {{ col?: number, row?: number }|null|undefined} b
 * @returns {boolean}
 */
export function isAdjacent(a, b) {
  if (!a || !b) return false;
  const col = Math.abs(Number(a.col) - Number(b.col));
  const row = Math.abs(Number(a.row) - Number(b.row));
  return (col === 1 && row === 0) || (col === 0 && row === 1);
}

/**
 * First empty cell next to `origin`: below, then right, left, and above.
 * @param {DelveZone[]} zones
 * @param {{ col: number, row: number }} origin
 * @returns {{ col: number, row: number }|null}
 */
export function firstOpenCell(zones, origin) {
  if (!origin) return null;
  const occupied = new Set((zones ?? []).map((zone) => `${zone.col},${zone.row}`));
  const directions = [[0, 1], [1, 0], [-1, 0], [0, -1]];
  for (let radius = 1; radius <= MAX_COORD; radius += 1) {
    for (const [dc, dr] of directions) {
      const col = origin.col + dc * radius;
      const row = origin.row + dr * radius;
      if (col < 0 || row < 1 || col > MAX_COORD || row > MAX_COORD) continue;
      if (!occupied.has(`${col},${row}`)) return { col, row };
    }
  }
  return null;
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
    col: 0,
    row: index + 1,
    connections: [],
  };
}

/**
 * @param {unknown} raw
 * @param {number} index
 * @returns {DelveZone}
 */
export function normalizeZone(raw, index) {
  const source = raw && typeof raw === "object" ? raw : {};
  return {
    id: String(source.id || `zone-${index}`),
    label: String(source.label ?? ""),
    blight: readBlight(source.blight),
    explored: flagOn(source.explored),
    revealed: flagOn(source.revealed),
    blightRevealed: flagOn(source.blightRevealed),
    col: clampCoord(source.col, 0),
    row: clampCoord(source.row, 1),
    connections: uniqueIds(source.connections),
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
  let zones;
  if (!incoming.some(hasGridFields)) {
    const depth = clampDepth(source.depth ?? (incoming.length || 1));
    zones = incoming.slice(0, depth).map((zone, index) => normalizeZone(zone, index));
    while (zones.length < depth) zones.push(normalizeZone(blankZone(zones.length), zones.length));
    layoutLinear(zones);
  } else {
    zones = incoming.slice(0, MAX_DEPTH).map((zone, index) => normalizeZone(zone, index));
    if (!zones.length) zones = [normalizeZone(blankZone(0), 0)];
    ensureUniqueIds(zones);
    placeZones(zones);
    linkZones(zones);
  }
  const marker = clampIndex(source.marker, zones.length);
  return {
    id: String(source.id ?? ""),
    name: String(source.name ?? "").trim(),
    delveClass: String(source.delveClass ?? "").trim(),
    depth: zones.length,
    marker,
    history: normalizeHistory(source.history, zones.length, marker),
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
 * A new delve is one column. The first zone is explored so the crew has
 * somewhere to stand. Each zone connects to the next.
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
  layoutLinear(zones);
  return normalizeDelve({
    id: createId(),
    name: input?.name,
    delveClass: input?.delveClass,
    marker: 0,
    history: [],
    zones,
    party: input?.party ?? [],
  });
}

/**
 * Grow or shrink from the end of the zone list. Added zones continue down
 * column A and connect to the zone directly above them.
 * @param {Delve} delve
 * @param {number} depth
 * @returns {Delve}
 */
export function resizeDepth(delve, depth) {
  const count = clampDepth(depth);
  const base = normalizeDelve(delve);
  if (!base) return delve;
  const zones = base.zones.map(copyZone);
  if (zones.length > count) {
    const removed = new Set(zones.slice(count).map((zone) => zone.id));
    const kept = zones.slice(0, count).map((zone) => ({
      ...zone,
      connections: zone.connections.filter((id) => !removed.has(id)),
    }));
    const marker = Math.min(base.marker, kept.length - 1);
    const history = trimHistory(base.history.filter((index) => index < kept.length), marker);
    return { ...base, depth: kept.length, marker, history, zones: kept };
  }
  while (zones.length < count) {
    const zone = blankZone(zones.length);
    zone.id = freshId(zones);
    const spot = nextInColumn(zones, 0);
    zone.col = spot.col;
    zone.row = spot.row;
    const above = zones.find((entry) => entry.col === spot.col && entry.row === spot.row - 1);
    if (above) {
      zone.connections = [above.id];
      above.connections = [...above.connections, zone.id];
    }
    zones.push(zone);
  }
  return {
    ...base,
    depth: zones.length,
    marker: Math.min(base.marker, zones.length - 1),
    zones,
  };
}

/**
 * @param {Delve} delve
 * @param {{ col?: number, row?: number, coord?: string, label?: string }|string} position
 * @param {() => string} [createId]
 * @returns {{ ok: true, zoneId: string, delve: Delve }|{ ok: false, reason: string }}
 */
export function addZone(delve, position, createId) {
  const base = normalizeDelve(delve);
  if (!base) return { ok: false, reason: "missing" };
  if (base.zones.length >= MAX_DEPTH) return { ok: false, reason: "full" };
  const spot = readPosition(position);
  if (!spot) return { ok: false, reason: "missing" };
  if (base.zones.some((zone) => zone.col === spot.col && zone.row === spot.row)) {
    return { ok: false, reason: "occupied" };
  }
  const zone = blankZone(base.zones.length);
  zone.id = typeof createId === "function" ? String(createId()) : freshId(base.zones);
  if (base.zones.some((entry) => entry.id === zone.id)) zone.id = freshId(base.zones);
  zone.col = spot.col;
  zone.row = spot.row;
  zone.label = String(spot.label ?? "").trim();
  const zones = base.zones.map(copyZone);
  const neighbors = zones.filter((entry) => isAdjacent(entry, zone));
  zone.connections = neighbors.map((entry) => entry.id);
  for (const neighbor of neighbors) neighbor.connections.push(zone.id);
  zones.push(zone);
  return {
    ok: true,
    zoneId: zone.id,
    delve: { ...base, depth: zones.length, zones },
  };
}

/**
 * @param {Delve} delve
 * @param {number|string} target
 * @returns {{ ok: true, delve: Delve }|{ ok: false, reason: string }}
 */
export function removeZone(delve, target) {
  const base = normalizeDelve(delve);
  if (!base) return { ok: false, reason: "missing" };
  const index = resolveZoneIndex(base, target);
  if (index == null) return { ok: false, reason: "missing" };
  if (base.zones.length <= 1) return { ok: false, reason: "last" };
  const removed = base.zones[index];
  let marker = base.marker;
  if (marker === index) {
    const neighbors = connectedIndexes(base, index);
    marker = neighbors[0] ?? (index > 0 ? index - 1 : 1);
  }
  const remap = (value) => (value > index ? value - 1 : value);
  const mappedMarker = remap(marker);
  const history = trimHistory(
    base.history.filter((value) => value !== index).map(remap),
    mappedMarker,
  );
  const zones = base.zones.filter((_, zoneIndex) => zoneIndex !== index).map((zone) => ({
    ...zone,
    connections: zone.connections.filter((id) => id !== removed.id),
  }));
  return {
    ok: true,
    delve: { ...base, depth: zones.length, marker: mappedMarker, history, zones },
  };
}

/**
 * @param {Delve} delve
 * @param {number|string} a
 * @param {number|string} b
 * @returns {{ ok: true, delve: Delve }|{ ok: false, reason: string }}
 */
export function connectZones(delve, a, b) {
  const base = normalizeDelve(delve);
  if (!base) return { ok: false, reason: "missing" };
  const left = resolveZoneIndex(base, a);
  const right = resolveZoneIndex(base, b);
  if (left == null || right == null) return { ok: false, reason: "missing" };
  if (left === right) return { ok: false, reason: "same" };
  const zones = base.zones.map(copyZone);
  const idA = zones[left].id;
  const idB = zones[right].id;
  if (!zones[left].connections.includes(idB)) zones[left].connections.push(idB);
  if (!zones[right].connections.includes(idA)) zones[right].connections.push(idA);
  return { ok: true, delve: { ...base, zones } };
}

/**
 * @param {Delve} delve
 * @param {number|string} a
 * @param {number|string} b
 * @returns {{ ok: true, delve: Delve }|{ ok: false, reason: string }}
 */
export function disconnectZones(delve, a, b) {
  const base = normalizeDelve(delve);
  if (!base) return { ok: false, reason: "missing" };
  const left = resolveZoneIndex(base, a);
  const right = resolveZoneIndex(base, b);
  if (left == null || right == null) return { ok: false, reason: "missing" };
  if (left === right) return { ok: false, reason: "same" };
  const idA = base.zones[left].id;
  const idB = base.zones[right].id;
  const zones = base.zones.map(copyZone);
  zones[left].connections = zones[left].connections.filter((id) => id !== idB);
  zones[right].connections = zones[right].connections.filter((id) => id !== idA);
  return { ok: true, delve: { ...base, zones } };
}

/**
 * Zone indexes connected to `index`.
 * @param {Delve} delve
 * @param {number} index
 * @returns {number[]}
 */
export function connectedIndexes(delve, index) {
  const zone = delve?.zones?.[index];
  if (!zone) return [];
  const ids = new Set(zone.connections ?? []);
  const found = [];
  delve.zones.forEach((other, otherIndex) => {
    if (otherIndex !== index && ids.has(other.id)) found.push(otherIndex);
  });
  return found;
}

/**
 * @param {Delve} delve
 * @param {number} a
 * @param {number} b
 * @returns {boolean}
 */
export function areConnected(delve, a, b) {
  if (a == null || b == null || a === b) return false;
  const left = delve?.zones?.[a];
  const right = delve?.zones?.[b];
  if (!left || !right) return false;
  return left.connections.includes(right.id);
}

/**
 * Where Back would go: the previous step of the walked path, or, when that
 * path was never recorded, the earlier zone in a straight column.
 * @param {Delve|null|undefined} delve
 * @returns {number|null}
 */
export function retreatIndex(delve) {
  if (!delve?.zones?.length) return null;
  const history = delve.history ?? [];
  if (history.length) {
    const index = history[history.length - 1];
    if (index >= 0 && index < delve.zones.length && index !== delve.marker) return index;
  }
  const earlier = connectedIndexes(delve, delve.marker).filter((index) => index < delve.marker);
  if (!earlier.length) return null;
  return Math.max(...earlier);
}

/**
 * A zone id, a coordinate such as "B3", or an index.
 * @param {Delve} delve
 * @param {number|string} target
 * @returns {number|null}
 */
export function resolveZoneIndex(delve, target) {
  if (!delve?.zones?.length) return null;
  if (typeof target === "number" && Number.isInteger(target)) {
    return target >= 0 && target < delve.zones.length ? target : null;
  }
  const text = String(target ?? "").trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) {
    const index = Math.floor(Number(text));
    return index >= 0 && index < delve.zones.length ? index : null;
  }
  const coord = parseCoord(text);
  if (coord) {
    const found = delve.zones.findIndex((zone) => zone.col === coord.col && zone.row === coord.row);
    if (found >= 0) return found;
  }
  const byId = delve.zones.findIndex((zone) => zone.id === text);
  return byId >= 0 ? byId : null;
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
  const base = normalizeDelve(delve);
  if (!base?.zones?.[index]) return base ?? delve;
  const zones = base.zones.map((zone, zoneIndex) => (
    zoneIndex === index
      ? { ...copyZone(zone), [flag]: !flagOn(zone[flag]) }
      : copyZone(zone)
  ));
  return { ...base, zones };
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
 * Coordinate plus the GM's label, kept apart so chat can localize the join.
 * @param {DelveZone|null|undefined} zone
 * @returns {{ coord: string, label: string }}
 */
export function zonePlaceParts(zone) {
  return {
    coord: formatCoord(zone?.col ?? 0, zone?.row ?? 1),
    label: String(zone?.label ?? "").trim(),
  };
}

/**
 * A stored flag is on only for real yes values. The strings "false" and "off"
 * are not on. Checkbox values such as "on" are on.
 * @param {unknown} value
 * @returns {boolean}
 */
export function flagOn(value) {
  if (value === true || value === 1) return true;
  if (typeof value === "string") {
    const text = value.trim().toLowerCase();
    return text === "true" || text === "on" || text === "yes";
  }
  return false;
}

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

/**
 * Move one step along a straight delve. Positive follows the single
 * higher-index connection. Negative retraces the walked path. A junction
 * with more than one way onward is refused so the caller can choose.
 *
 * @param {Delve} delve
 * @param {number} direction
 * @returns {MoveResult}
 */
export function moveDelve(delve, direction) {
  if (direction < 0) return backDelve(delve);
  return advanceDelve(delve);
}

/**
 * @param {Delve} delve
 * @returns {MoveResult}
 */
export function advanceDelve(delve) {
  const base = normalizeDelve(delve);
  if (!base) return { ok: false, reason: "missing" };
  const ahead = connectedIndexes(base, base.marker).filter((index) => index > base.marker);
  if (!ahead.length) return { ok: false, reason: "end" };
  if (ahead.length > 1) {
    return {
      ok: false,
      reason: "branch",
      choices: ahead.map((index) => ({
        index,
        id: base.zones[index].id,
        coord: formatCoord(base.zones[index].col, base.zones[index].row),
      })),
    };
  }
  return moveToZone(base, ahead[0]);
}

/**
 * Retrace the path the crew actually walked. With no recorded path, step
 * back along the column (a delve saved before paths were stored).
 * @param {Delve} delve
 * @returns {MoveResult}
 */
export function backDelve(delve) {
  const base = normalizeDelve(delve);
  if (!base) return { ok: false, reason: "missing" };
  const history = [...base.history];
  if (history.length) {
    const to = history.pop();
    return finishMove(base, to, history, { back: true });
  }
  const earlier = connectedIndexes(base, base.marker).filter((index) => index < base.marker);
  if (!earlier.length) return { ok: false, reason: "start" };
  return finishMove(base, Math.max(...earlier), [], { back: true });
}

/**
 * Move the crew onto a zone. The destination is marked explored. Blight is
 * the level on that zone: one move enters one zone, and a jump does not
 * treat skipped zones as ground the crew walked.
 *
 * Pass `jump: true` to leave the connected paths. Otherwise the zone has
 * to share a connection with where the crew is now.
 *
 * @param {Delve} delve
 * @param {number|string} target
 * @param {{ jump?: boolean }} [options]
 * @returns {MoveResult}
 */
export function moveToZone(delve, target, options = {}) {
  const base = normalizeDelve(delve);
  if (!base) return { ok: false, reason: "missing" };
  const index = resolveZoneIndex(base, target);
  if (index == null) return { ok: false, reason: "missing" };
  if (index === base.marker) return { ok: false, reason: "same" };
  const connected = areConnected(base, base.marker, index);
  if (!connected && !options.jump) return { ok: false, reason: "unconnected" };
  const history = [...base.history, base.marker].slice(-MAX_DEPTH);
  return finishMove(base, index, history, { jump: !connected });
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
 * Bounds of the cells to draw. `pad` adds an empty ring so the GM can click
 * a free square. An empty list draws a small blank grid.
 * @param {Array<{ col: number, row: number }>|null|undefined} zones
 * @param {number} [pad]
 */
export function gridBounds(zones, pad = 0) {
  const extra = Math.max(0, Math.floor(Number(pad) || 0));
  if (!zones?.length) return { minCol: 0, maxCol: 2, minRow: 1, maxRow: 4 };
  let minCol = Infinity;
  let maxCol = -Infinity;
  let minRow = Infinity;
  let maxRow = -Infinity;
  for (const zone of zones) {
    minCol = Math.min(minCol, zone.col);
    maxCol = Math.max(maxCol, zone.col);
    minRow = Math.min(minRow, zone.row);
    maxRow = Math.max(maxRow, zone.row);
  }
  return {
    minCol: Math.max(0, minCol - extra),
    maxCol: maxCol + extra,
    minRow: Math.max(1, minRow - extra),
    maxRow: maxRow + extra,
  };
}

/**
 * Rows, columns, and connection lines for a map. Pass only the zones the
 * viewer is allowed to see. Connections to a zone that is not in the list
 * are not drawn.
 * @param {DelveZone[]} zones
 * @param {{ pad?: number, currentIndex?: number, markReachable?: boolean }} [options]
 */
export function layoutGrid(zones, options = {}) {
  const list = Array.isArray(zones) ? zones : [];
  const bounds = gridBounds(list, options.pad ?? 0);
  const columns = [];
  for (let col = bounds.minCol; col <= bounds.maxCol; col += 1) columns.push(columnLabel(col));
  const rowNumbers = [];
  for (let row = bounds.minRow; row <= bounds.maxRow; row += 1) rowNumbers.push(row);
  const byPos = new Map();
  list.forEach((zone, index) => byPos.set(`${zone.col},${zone.row}`, index));
  const currentIndex = Number.isInteger(options.currentIndex) ? options.currentIndex : -1;
  const current = list[currentIndex];
  const connected = new Set();
  if (options.markReachable && current) {
    const ids = new Set(current.connections ?? []);
    list.forEach((zone, index) => {
      if (index !== currentIndex && ids.has(zone.id)) connected.add(index);
    });
  }
  const rows = rowNumbers.map((row) => ({
    label: String(row),
    cells: columns.map((_, offset) => {
      const col = bounds.minCol + offset;
      const index = byPos.has(`${col},${row}`) ? byPos.get(`${col},${row}`) : null;
      const zone = index == null ? null : list[index];
      const known = zone ? zone.blightKnown !== false : false;
      return {
        col,
        row,
        index,
        empty: index == null,
        coord: formatCoord(col, row),
        label: zone?.label ?? "",
        blight: known ? (zone?.blight ?? null) : null,
        blightKnown: known,
        explored: Boolean(zone?.explored),
        revealed: Boolean(zone?.revealed),
        identified: zone ? Boolean(zone.identified ?? (zone.explored || zone.revealed)) : false,
        current: index != null && index === currentIndex,
        reachable: index != null && connected.has(index),
      };
    }),
  }));
  const links = [];
  const seen = new Set();
  const byId = new Map(list.map((zone) => [zone.id, zone]));
  for (const zone of list) {
    for (const id of zone.connections ?? []) {
      const other = byId.get(id);
      if (!other || other === zone) continue;
      const pair = [zone.id, id].sort().join("\0");
      if (seen.has(pair)) continue;
      seen.add(pair);
      links.push(linkEnds(
        cellCenter(zone.col, bounds.minCol),
        cellCenter(zone.row, bounds.minRow),
        cellCenter(other.col, bounds.minCol),
        cellCenter(other.row, bounds.minRow),
      ));
    }
  }
  return {
    columns,
    rows,
    links,
    width: columns.length * GRID_CELL,
    height: rowNumbers.length * GRID_CELL,
    cell: GRID_CELL,
    colCount: columns.length,
    rowCount: rowNumbers.length,
    bounds,
  };
}

/**
 * What a player is allowed to see. Unexplored, unrevealed zones are omitted,
 * including their labels, coordinates, and blight. Connections are included
 * only when both ends are visible, so a hidden branch is not drawn.
 * The crew's current zone is always included, but its blight and label stay
 * hidden until that zone is explored or the GM reveals them.
 *
 * @param {Delve|null|undefined} delve
 * @returns {PublicDelve|null}
 */
export function projectDelve(delve) {
  if (!delve) return null;
  /** @type {PublicZone[]} */
  const zones = [];
  /** @type {Map<string, PublicZone>} */
  const visible = new Map();
  delve.zones.forEach((zone, index) => {
    const identified = Boolean(zone.explored || zone.revealed);
    const current = index === delve.marker;
    if (!identified && !current) return;
    const blightKnown = Boolean(zone.explored || zone.blightRevealed);
    const pub = {
      step: zones.length + 1,
      col: zone.col,
      row: zone.row,
      coord: formatCoord(zone.col, zone.row),
      current,
      explored: Boolean(zone.explored),
      identified,
      label: identified ? zone.label : "",
      blightKnown,
      blight: blightKnown ? zone.blight : null,
      connections: [],
    };
    zones.push(pub);
    visible.set(zone.id, pub);
  });
  delve.zones.forEach((zone) => {
    const pub = visible.get(zone.id);
    if (!pub) return;
    pub.connections = (zone.connections ?? [])
      .map((id) => visible.get(id)?.coord)
      .filter(Boolean);
  });
  const path = [];
  for (const index of [...(delve.history ?? []), delve.marker]) {
    const zone = delve.zones[index];
    if (!zone || !visible.has(zone.id)) continue;
    const identified = Boolean(zone.explored || zone.revealed);
    path.push({
      coord: formatCoord(zone.col, zone.row),
      label: identified ? zone.label : "",
    });
  }
  return {
    id: delve.id,
    name: delve.name,
    delveClass: delve.delveClass,
    zones,
    path,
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
 * @param {Delve} base
 * @param {number} to
 * @param {number[]} history
 * @param {{ back?: boolean, jump?: boolean }} flags
 * @returns {MoveResult}
 */
function finishMove(base, to, history, flags = {}) {
  if (!Number.isInteger(to) || to < 0 || to >= base.zones.length) {
    return { ok: false, reason: "missing" };
  }
  if (to === base.marker) return { ok: false, reason: "same" };
  const from = base.marker;
  const zones = base.zones.map((zone, index) => (
    index === to ? { ...copyZone(zone), explored: true } : copyZone(zone)
  ));
  const summary = blightSummary(zones, [to]);
  const back = Boolean(flags.back);
  return {
    ok: true,
    direction: back ? -1 : 1,
    back,
    jump: Boolean(flags.jump) && !back,
    from,
    to,
    crossed: [to],
    blight: summary.blight,
    blightMissing: summary.blightMissing,
    fromCoord: formatCoord(zones[from].col, zones[from].row),
    toCoord: formatCoord(zones[to].col, zones[to].row),
    delve: { ...base, marker: to, history, zones, depth: zones.length },
  };
}

/**
 * @param {DelveZone[]} zones
 */
function layoutLinear(zones) {
  zones.forEach((zone, index) => {
    zone.col = 0;
    zone.row = index + 1;
    const links = [];
    if (index > 0) links.push(zones[index - 1].id);
    if (index < zones.length - 1) links.push(zones[index + 1].id);
    zone.connections = links;
  });
}

/**
 * @param {unknown} zone
 * @returns {boolean}
 */
function hasGridFields(zone) {
  if (!zone || typeof zone !== "object") return false;
  return Object.prototype.hasOwnProperty.call(zone, "col")
    || Object.prototype.hasOwnProperty.call(zone, "row");
}

/**
 * @param {DelveZone[]} zones
 */
function ensureUniqueIds(zones) {
  const seen = new Set();
  zones.forEach((zone, index) => {
    let id = zone.id || `zone-${index}`;
    while (seen.has(id)) id = `${id}~${index}`;
    zone.id = id;
    seen.add(id);
  });
}

/**
 * @param {DelveZone[]} zones
 */
function placeZones(zones) {
  const occupied = new Set();
  for (const zone of zones) {
    let col = zone.col == null ? 0 : zone.col;
    let row = zone.row == null ? 1 : zone.row;
    while (occupied.has(`${col},${row}`) && col <= MAX_COORD) {
      row += 1;
      if (row > MAX_COORD) {
        col += 1;
        row = 1;
      }
    }
    zone.col = col;
    zone.row = row;
    occupied.add(`${col},${row}`);
  }
}

/**
 * Drop dangling links and make every connection run both ways.
 * @param {DelveZone[]} zones
 */
function linkZones(zones) {
  const byId = new Map(zones.map((zone) => [zone.id, zone]));
  for (const zone of zones) {
    zone.connections = zone.connections.filter((id) => id !== zone.id && byId.has(id));
  }
  for (const zone of zones) {
    for (const id of [...zone.connections]) {
      const other = byId.get(id);
      if (other && !other.connections.includes(zone.id)) other.connections.push(zone.id);
    }
  }
}

/**
 * @param {DelveZone[]} zones
 * @param {number} col
 * @returns {{ col: number, row: number }}
 */
function nextInColumn(zones, col) {
  const occupied = new Set(zones.map((zone) => `${zone.col},${zone.row}`));
  const inColumn = zones.filter((zone) => zone.col === col);
  let row = inColumn.length ? Math.max(...inColumn.map((zone) => zone.row)) + 1 : 1;
  let nextCol = col;
  while (occupied.has(`${nextCol},${row}`) && nextCol <= MAX_COORD) {
    row += 1;
    if (row > MAX_COORD) {
      nextCol += 1;
      row = 1;
    }
  }
  return { col: nextCol, row };
}

/**
 * @param {unknown} position
 * @returns {{ col: number, row: number, label?: string }|null}
 */
function readPosition(position) {
  if (typeof position === "string") {
    const parsed = parseCoord(position);
    return parsed ? { ...parsed } : null;
  }
  if (!position || typeof position !== "object") return null;
  const source = /** @type {Record<string, unknown>} */ (position);
  if (source.coord) {
    const parsed = parseCoord(source.coord);
    if (!parsed) return null;
    return { ...parsed, label: source.label == null ? undefined : String(source.label) };
  }
  const col = clampCoord(source.col, 0);
  const row = clampCoord(source.row, 1);
  if (col == null || row == null) return null;
  return { col, row, label: source.label == null ? undefined : String(source.label) };
}

/**
 * @param {DelveZone} zone
 * @returns {DelveZone}
 */
function copyZone(zone) {
  return { ...zone, connections: [...(zone.connections ?? [])] };
}

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function uniqueIds(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const ids = [];
  for (const entry of value) {
    const id = String(entry ?? "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * @param {unknown} value
 * @param {number} length
 * @param {number} marker
 * @returns {number[]}
 */
function normalizeHistory(value, length, marker) {
  if (!Array.isArray(value)) return [];
  const history = [];
  for (const entry of value) {
    const index = Math.floor(Number(entry));
    if (!Number.isInteger(index) || index < 0 || index >= length) continue;
    history.push(index);
  }
  return trimHistory(history, marker).slice(-MAX_DEPTH);
}

/**
 * @param {number[]} history
 * @param {number} marker
 * @returns {number[]}
 */
function trimHistory(history, marker) {
  const next = [...history];
  while (next.length && next[next.length - 1] === marker) next.pop();
  return next;
}

/**
 * @param {DelveZone[]} zones
 * @returns {string}
 */
function freshId(zones) {
  const used = new Set(zones.map((zone) => zone.id));
  let n = zones.length;
  let id = `zone-${n}`;
  while (used.has(id)) {
    n += 1;
    id = `zone-${n}`;
  }
  return id;
}

/**
 * @param {number} value
 * @param {number} min
 * @returns {number}
 */
function cellCenter(value, min) {
  return (value - min) * GRID_CELL + GRID_CELL / 2;
}

/**
 * Stop the line at the edge of each square so it reads as a path between
 * zones. The square is 10px smaller than the cell.
 * @returns {{ x1: number, y1: number, x2: number, y2: number }}
 */
function linkEnds(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const trim = (GRID_CELL - 10) / 2;
  if (length <= trim * 2) return { x1, y1, x2, y2 };
  const scale = trim / length;
  return {
    x1: x1 + dx * scale,
    y1: y1 + dy * scale,
    x2: x2 - dx * scale,
    y2: y2 - dy * scale,
  };
}

/**
 * @param {unknown} value
 * @param {number} min
 * @returns {number|null}
 */
function clampCoord(value, min) {
  if (value == null || value === "") return null;
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed)) return null;
  return Math.min(MAX_COORD, Math.max(min, parsed));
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
 * @property {number|null} col
 * @property {number|null} row
 * @property {string[]} connections
 * @property {boolean} [blightKnown]
 * @property {boolean} [identified]
 */

/**
 * @typedef {object} Delve
 * @property {string} id
 * @property {string} name
 * @property {string} delveClass
 * @property {number} depth
 * @property {number} marker
 * @property {number[]} history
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
 * @property {number} [holders]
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
 * @property {number} col
 * @property {number} row
 * @property {string} coord
 * @property {boolean} current
 * @property {boolean} explored
 * @property {boolean} identified
 * @property {string} label
 * @property {boolean} blightKnown
 * @property {number|null} blight
 * @property {string[]} connections
 */

/**
 * @typedef {object} PublicPathStep
 * @property {string} coord
 * @property {string} label
 */

/**
 * @typedef {object} PublicDelve
 * @property {string} id
 * @property {string} name
 * @property {string} delveClass
 * @property {PublicZone[]} zones
 * @property {PublicPathStep[]} path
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
 * @typedef {object} MoveChoice
 * @property {number} index
 * @property {string} id
 * @property {string} coord
 */

/**
 * @typedef {object} MoveSuccess
 * @property {true} ok
 * @property {number} direction
 * @property {boolean} back
 * @property {boolean} jump
 * @property {number} from
 * @property {number} to
 * @property {number[]} crossed
 * @property {number} blight
 * @property {boolean} blightMissing
 * @property {string} fromCoord
 * @property {string} toCoord
 * @property {Delve} delve
 */

/**
 * @typedef {object} MoveFailure
 * @property {false} ok
 * @property {string} reason
 * @property {MoveChoice[]} [choices]
 */

/**
 * @typedef {MoveSuccess|MoveFailure} MoveResult
 */
