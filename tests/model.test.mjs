import assert from "node:assert/strict";
import test from "node:test";
import { placePanel } from "../scripts/ui.mjs";
import {
  addZone,
  advanceDelve,
  applyClaim,
  arrivalPhrase,
  backDelve,
  connectZones,
  createDelve,
  disconnectZones,
  fairRemainingShare,
  flagOn,
  formatCoord,
  layoutGrid,
  moveDelve,
  moveToZone,
  orderByCharacter,
  normalizeState,
  parseCoord,
  planSupplyChange,
  projectDelve,
  projectState,
  removeZone,
  resizeDepth,
  supplyQuantityPath,
  toggleZoneFlag,
} from "../scripts/model.mjs";

function ids() {
  let n = 0;
  return () => `id-${n += 1}`;
}

function sampleDelve() {
  return createDelve({ name: "North dig", delveClass: "cave", depth: 4 }, ids());
}

test("a new delve is one column, starts explored, and hides the rest", () => {
  const delve = sampleDelve();
  assert.equal(delve.depth, 4);
  assert.equal(delve.marker, 0);
  assert.deepEqual(delve.history, []);
  assert.deepEqual(delve.zones.map((zone) => formatCoord(zone.col, zone.row)), ["A1", "A2", "A3", "A4"]);
  assert.equal(delve.zones[0].explored, true);
  assert.equal(delve.zones[1].explored, false);
  assert.equal(delve.zones[0].blight, null);
  assert.deepEqual(delve.zones[0].connections, [delve.zones[1].id]);
  assert.deepEqual(delve.zones[1].connections, [delve.zones[0].id, delve.zones[2].id]);
  assert.deepEqual(delve.zones[3].connections, [delve.zones[2].id]);

  const visible = projectDelve(delve);
  assert.equal(visible.zones.length, 1);
  assert.equal(visible.zones[0].coord, "A1");
  assert.equal(visible.zones[0].current, true);
  assert.equal(visible.zones[0].blightKnown, true);
  assert.equal(visible.zones[0].blight, null);
  assert.deepEqual(visible.zones[0].connections, []);
  assert.deepEqual(visible.path.map((step) => step.coord), ["A1"]);
});

test("a saved linear delve without a grid becomes one column", () => {
  const state = normalizeState({
    activeDelveId: "old",
    delves: {
      old: {
        id: "old",
        name: "Old shaft",
        delveClass: "mine",
        depth: 3,
        marker: 1,
        zones: [
          { id: "a", label: "Mouth", blight: 0, explored: true, revealed: false, blightRevealed: false },
          { id: "b", label: "Hall", blight: 2, explored: true, revealed: true, blightRevealed: true },
          { id: "c", label: "Secret", blight: 7, explored: false, revealed: false, blightRevealed: false },
        ],
        party: ["p1"],
      },
    },
  });
  const delve = state.delves.old;
  assert.equal(delve.marker, 1);
  assert.deepEqual(delve.history, []);
  assert.deepEqual(delve.zones.map((zone) => [zone.col, zone.row]), [[0, 1], [0, 2], [0, 3]]);
  assert.deepEqual(delve.zones[0].connections, ["b"]);
  assert.deepEqual(delve.zones[1].connections, ["a", "c"]);
  assert.deepEqual(delve.zones[2].connections, ["b"]);
  assert.equal(delve.zones[0].label, "Mouth");
  assert.equal(delve.zones[0].blight, 0);
  assert.equal(delve.zones[1].label, "Hall");
  assert.equal(delve.zones[1].blight, 2);
  assert.equal(delve.zones[1].explored, true);
  assert.equal(delve.zones[1].revealed, true);
  assert.equal(delve.zones[1].blightRevealed, true);
  assert.equal(delve.zones[2].label, "Secret");
  assert.equal(delve.zones[2].explored, false);
  assert.equal(delve.zones[2].blight, 7);
  assert.deepEqual(delve.party, ["p1"]);

  const back = backDelve(delve);
  assert.equal(back.ok, true);
  assert.equal(back.back, true);
  assert.equal(back.delve.marker, 0);
  assert.deepEqual(back.delve.history, []);
  const forward = advanceDelve(delve);
  assert.equal(forward.ok, true);
  assert.equal(forward.delve.marker, 2);
});

test("a grid delve keeps its branches when it is loaded again", () => {
  let delve = sampleDelve();
  const added = addZone(delve, { col: 1, row: 2, label: "Side" }, () => "side");
  delve = added.delve;
  const again = normalizeState({
    delves: { [delve.id]: delve },
    activeDelveId: delve.id,
  }).delves[delve.id];
  const side = again.zones.find((zone) => zone.id === "side");
  assert.equal(side.label, "Side");
  assert.equal(formatCoord(side.col, side.row), "B2");
  assert.ok(side.connections.includes(again.zones[1].id));
  assert.ok(again.zones[1].connections.includes("side"));
  assert.equal(again.zones.length, 5);
});

test("coordinates round-trip, and a one-sided link is repaired", () => {
  assert.equal(formatCoord(0, 1), "A1");
  assert.equal(formatCoord(1, 12), "B12");
  assert.equal(formatCoord(26, 3), "AA3");
  assert.deepEqual(parseCoord("b12"), { col: 1, row: 12 });
  assert.equal(parseCoord("nope"), null);
  const state = normalizeState({
    delves: {
      dig: {
        name: "Dig",
        marker: 0,
        zones: [
          { id: "a", col: 0, row: 1, explored: true, connections: ["b", "missing"] },
          { id: "b", col: 0, row: 2, connections: [] },
          { id: "c", col: 0, row: 2, label: "Bump" },
        ],
      },
    },
  });
  const delve = state.delves.dig;
  assert.deepEqual(delve.zones[0].connections, ["b"]);
  assert.deepEqual(delve.zones[1].connections, ["a"]);
  assert.equal(formatCoord(delve.zones[2].col, delve.zones[2].row), "A3");
  assert.equal(delve.zones[2].label, "Bump");
});

test("a new zone connects only to orthogonal neighbors", () => {
  const delve = sampleDelve();
  const added = addZone(delve, { col: 1, row: 2 }, () => "side");
  assert.equal(added.ok, true);
  const side = added.delve.zones.at(-1);
  assert.deepEqual(side.connections, [delve.zones[1].id]);
  assert.ok(added.delve.zones[1].connections.includes("side"));
  assert.equal(added.delve.zones[0].connections.includes("side"), false);
  assert.equal(added.delve.zones[2].connections.includes("side"), false);

  const far = addZone(delve, "D8", () => "far");
  assert.equal(far.ok, true);
  assert.deepEqual(far.delve.zones.at(-1).connections, []);
  assert.equal(addZone(added.delve, { col: 1, row: 2 }, () => "again").reason, "occupied");
});

test("connect and disconnect change who the crew can walk to", () => {
  const delve = sampleDelve();
  const cut = disconnectZones(delve, 0, 1);
  assert.equal(cut.ok, true);
  assert.equal(cut.delve.zones[0].connections.includes(delve.zones[1].id), false);
  assert.equal(cut.delve.zones[1].connections.includes(delve.zones[0].id), false);
  assert.equal(moveToZone(cut.delve, 1).reason, "unconnected");
  const linked = connectZones(cut.delve, "A1", delve.zones[1].id);
  assert.equal(linked.ok, true);
  const moved = moveToZone(linked.delve, 1);
  assert.equal(moved.ok, true);
  assert.equal(moved.delve.marker, 1);
});

test("advancing does not mark ground the crew has not entered", () => {
  const delve = sampleDelve();
  const moved = moveDelve(delve, 1);
  assert.equal(moved.ok, true);
  assert.equal(moved.delve.marker, 1);
  assert.equal(moved.jump, false);
  assert.equal(moved.back, false);
  assert.deepEqual(moved.crossed, [1]);
  assert.equal(moved.delve.zones[0].explored, true);
  assert.equal(moved.delve.zones[1].explored, true);
  assert.equal(moved.delve.zones[2].explored, false);
  assert.equal(moved.delve.zones[3].explored, false);
  assert.deepEqual(moved.delve.history, [0]);
});

test("a zone flag toggle does not change the other zones", () => {
  const delve = sampleDelve();
  const toggled = toggleZoneFlag(delve, 2, "explored");
  assert.equal(toggled.zones[0].explored, true);
  assert.equal(toggled.zones[1].explored, false);
  assert.equal(toggled.zones[2].explored, true);
  assert.equal(toggled.zones[2].col, delve.zones[2].col);
  assert.deepEqual(toggled.zones[2].connections, delve.zones[2].connections);
  assert.equal(toggleZoneFlag(toggled, 2, "explored").zones[2].explored, false);
  assert.equal(flagOn("false"), false);
  assert.equal(flagOn("off"), false);
  assert.equal(flagOn(false), false);
  assert.equal(flagOn("on"), true);
});

test("a fair supply share is an even slice capped by what they hold", () => {
  assert.equal(fairRemainingShare({ requested: 2, groupSpent: 0, holders: 2, held: 3 }), 1);
  assert.equal(fairRemainingShare({ requested: 5, groupSpent: 0, holders: 2, held: 1 }), 1);
  assert.equal(fairRemainingShare({ requested: 2, groupSpent: 2, holders: 2, held: 4 }), 0);
});

test("the assigned character is listed before other owned explorers", () => {
  const ordered = orderByCharacter([
    { id: "b", name: "Explorer B" },
    { id: "a", name: "Explorer A" },
  ], "b");
  assert.deepEqual(ordered.map((entry) => entry.id), ["b", "a"]);
});

test("retreat is described as going back, not onward", () => {
  assert.equal(arrivalPhrase(1, ""), "forward");
  assert.equal(arrivalPhrase(1, "Shaft"), "forward-named");
  assert.equal(arrivalPhrase(-1, ""), "back");
  assert.equal(arrivalPhrase(-1, "Mouth"), "back-named");
});

test("advancing flags the entered zone and uses the highest entered blight", () => {
  const original = sampleDelve();
  original.zones[1].blight = 1;
  original.zones[2].blight = 4;
  original.zones[3].blight = null;
  const first = moveDelve(original, 1);
  assert.equal(first.ok, true);
  assert.equal(first.blight, 1);
  assert.equal(first.blightMissing, false);
  assert.equal(first.toCoord, "A2");
  assert.equal(first.delve.marker, 1);
  assert.equal(first.delve.zones[1].explored, true);
  assert.equal(original.marker, 0, "movement does not edit the stored delve in place");
  assert.equal(original.zones[1].explored, false);

  const second = moveDelve(first.delve, 1);
  assert.equal(second.blight, 4);
  assert.equal(second.delve.zones[2].explored, true);
});

test("blank blight is missing, and zero is a real entered level", () => {
  const delve = sampleDelve();
  delve.zones[1].blight = 0;
  const zero = moveDelve(delve, 1);
  assert.equal(zero.blight, 0);
  assert.equal(zero.blightMissing, false);

  const blank = sampleDelve();
  const missing = moveDelve(blank, 1);
  assert.equal(missing.blight, 0);
  assert.equal(missing.blightMissing, true);
});

test("the crew cannot walk off either end of a straight delve", () => {
  const delve = sampleDelve();
  assert.deepEqual(moveDelve(delve, -1), { ok: false, reason: "start" });
  let cursor = delve;
  while (cursor.marker < cursor.depth - 1) {
    const moved = moveDelve(cursor, 1);
    assert.equal(moved.ok, true);
    cursor = moved.delve;
  }
  assert.deepEqual(moveDelve(cursor, 1), { ok: false, reason: "end" });
});

test("retreating marks the ground the crew falls back onto", () => {
  let delve = sampleDelve();
  delve = moveDelve(delve, 1).delve;
  delve.zones[0].explored = false;
  const back = moveDelve(delve, -1);
  assert.equal(back.ok, true);
  assert.equal(back.direction, -1);
  assert.equal(back.back, true);
  assert.equal(back.delve.marker, 0);
  assert.equal(back.delve.zones[0].explored, true);
  assert.deepEqual(back.delve.history, []);
});

test("back retraces the path that was walked, including a branch", () => {
  let delve = sampleDelve();
  const added = addZone(delve, { col: 1, row: 1, label: "Side tunnel" }, () => "side");
  delve = added.delve;
  const side = delve.zones.findIndex((zone) => zone.id === "side");
  const onto = moveToZone(delve, side);
  assert.equal(onto.ok, true);
  assert.equal(onto.delve.zones[side].explored, true);
  assert.equal(onto.toCoord, "B1");
  const back = backDelve(onto.delve);
  assert.equal(back.ok, true);
  assert.equal(back.delve.marker, 0);
  assert.equal(back.toCoord, "A1");
  assert.notEqual(back.delve.marker, 1);
  const branched = advanceDelve(back.delve);
  assert.equal(branched.ok, false);
  assert.equal(branched.reason, "branch");
  assert.equal(branched.choices.length, 2);
});

test("a jump can reach a zone that is not connected, and blight is only the zone entered", () => {
  const delve = sampleDelve();
  delve.zones[1].blight = 9;
  delve.zones[3].blight = 2;
  const blocked = moveToZone(delve, 3);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "unconnected");
  assert.equal(delve.zones[3].explored, false);
  const jumped = moveToZone(delve, "A4", { jump: true });
  assert.equal(jumped.ok, true);
  assert.equal(jumped.jump, true);
  assert.equal(jumped.delve.marker, 3);
  assert.equal(jumped.delve.zones[3].explored, true);
  assert.equal(jumped.delve.zones[1].explored, false);
  assert.equal(jumped.delve.zones[2].explored, false);
  assert.deepEqual(jumped.crossed, [3]);
  assert.equal(jumped.blight, 2);
  assert.equal(jumped.blightMissing, false);
  const back = backDelve(jumped.delve);
  assert.equal(back.delve.marker, 0);
});

test("removing a zone drops its links and keeps the crew on ground that remains", () => {
  let delve = sampleDelve();
  delve = moveDelve(delve, 1).delve;
  const removed = removeZone(delve, 3);
  assert.equal(removed.ok, true);
  assert.equal(removed.delve.zones.length, 3);
  assert.equal(removed.delve.marker, 1);
  assert.equal(removed.delve.zones[2].connections.includes(delve.zones[3].id), false);
  const current = removeZone(removed.delve, 1);
  assert.equal(current.ok, true);
  assert.equal(current.delve.zones.some((zone) => zone.id === removed.delve.zones[1].id), false);
  assert.ok(current.delve.zones[current.delve.marker]);
  assert.equal(removeZone(createDelve({ name: "One", depth: 1 }, ids()), 0).reason, "last");
});

test("depth edits keep entered zones and clamp the marker", () => {
  let delve = sampleDelve();
  delve = moveDelve(delve, 1).delve;
  delve.zones[1].label = "Shaft";
  delve.zones[1].blight = 3;
  const longer = resizeDepth(delve, 6);
  assert.equal(longer.depth, 6);
  assert.equal(longer.zones[1].label, "Shaft");
  assert.equal(longer.zones[1].blight, 3);
  assert.equal(longer.zones[5].explored, false);
  assert.equal(formatCoord(longer.zones[5].col, longer.zones[5].row), "A6");
  assert.ok(longer.zones[5].connections.includes(longer.zones[4].id));

  const shorter = resizeDepth(longer, 1);
  assert.equal(shorter.depth, 1);
  assert.equal(shorter.marker, 0);
  assert.equal(shorter.zones.length, 1);
  assert.deepEqual(shorter.zones[0].connections, []);

  assert.equal(resizeDepth(delve, 0).depth, 1);
  assert.equal(resizeDepth(delve, 500).depth, 100);
});

test("a saved window size is kept, and only shrinks when the browser is smaller", () => {
  const desktop = { width: 1400, height: 900 };
  const preferred = { width: 680, height: 680 };
  assert.deepEqual(placePanel(null, preferred, desktop), { width: 680, height: 680 });
  const saved = placePanel({ width: 700, height: 600, left: 20, top: 40 }, preferred, desktop);
  assert.equal(saved.width, 700);
  assert.equal(saved.height, 600);
  assert.equal(saved.left, 20);
  assert.equal(saved.top, 40);
  const narrow = placePanel({ width: 640, height: 700 }, preferred, { width: 447, height: 900 });
  assert.equal(narrow.width, 447);
  assert.equal(narrow.height, 700);
});

test("a straight column does not invent an empty column beside it", () => {
  const delve = sampleDelve();
  const grid = layoutGrid(delve.zones, { pad: 0, currentIndex: 0 });
  assert.deepEqual(grid.columns, ["A"]);
  assert.equal(grid.columns.includes("B"), false);
  assert.deepEqual(grid.rows.map((row) => row.label), ["1", "2", "3", "4"]);
});

test("the map draws a link only between zones it was given", () => {
  let delve = sampleDelve();
  delve = moveDelve(delve, 1).delve;
  const grid = layoutGrid(delve.zones, { pad: 1, currentIndex: delve.marker, markReachable: true });
  assert.equal(grid.columns[0], "A");
  assert.ok(grid.columns.includes("B"));
  const current = grid.rows.flatMap((row) => row.cells).find((cell) => cell.current);
  assert.equal(current.coord, "A2");
  const reachable = grid.rows.flatMap((row) => row.cells).filter((cell) => cell.reachable);
  assert.deepEqual(reachable.map((cell) => cell.coord).sort(), ["A1", "A3"]);
  assert.equal(grid.links.length, 3);
});

test("players do not receive unexplored zones, their labels, blight, or connections", () => {
  const delve = sampleDelve();
  delve.zones[0].blight = 1;
  delve.zones[0].label = "Mouth";
  delve.zones[2].blight = 7;
  delve.zones[2].label = "Secret";
  delve.marker = 0;

  const projected = projectDelve(delve);
  assert.equal(projected.zones.length, 1);
  assert.equal(projected.zones[0].label, "Mouth");
  assert.equal(projected.zones[0].coord, "A1");
  assert.equal(JSON.stringify(projected).includes("Secret"), false);
  assert.equal(JSON.stringify(projected).includes("A3"), false);
  assert.equal(JSON.stringify(projected).includes("7"), false);

  delve.zones[2].revealed = true;
  const revealed = projectDelve(delve);
  const secret = revealed.zones.find((zone) => zone.label === "Secret");
  assert.ok(secret);
  assert.equal(secret.coord, "A3");
  assert.equal(secret.blightKnown, false);
  assert.equal(secret.blight, null);
  assert.equal(revealed.zones[0].connections.includes("A3"), false);
  assert.equal(secret.connections.includes("A1"), false);

  delve.zones[2].blightRevealed = true;
  const blightShown = projectDelve(delve);
  assert.equal(blightShown.zones.find((zone) => zone.label === "Secret").blight, 7);
});

test("a hidden branch is left out of the player map even from the crew's zone", () => {
  let delve = sampleDelve();
  const added = addZone(delve, { col: 1, row: 1, label: "Hidden branch" }, () => "side");
  added.delve.zones.at(-1).blight = 8;
  delve = moveToZone(added.delve, 1).delve;
  const projected = projectDelve(delve);
  const encoded = JSON.stringify(projected);
  assert.equal(encoded.includes("Hidden branch"), false);
  assert.equal(encoded.includes("B1"), false);
  assert.equal(encoded.includes("\"blight\":8"), false);
  assert.deepEqual(projected.zones.map((zone) => zone.coord), ["A1", "A2"]);
  assert.ok(projected.zones[0].connections.includes("A2"));
  assert.equal(projected.zones[0].connections.includes("B1"), false);
  assert.deepEqual(projected.path.map((step) => step.coord), ["A1", "A2"]);
});

test("the current zone is visible even before it is explored, without its blight", () => {
  const delve = sampleDelve();
  delve.marker = 2;
  delve.zones[2].blight = 5;
  delve.zones[2].label = "Unnamed yet";
  delve.zones[2].explored = false;
  const projected = projectDelve(delve);
  assert.equal(projected.zones.length, 2);
  const here = projected.zones.find((zone) => zone.current);
  assert.equal(here.coord, "A3");
  assert.equal(here.identified, false);
  assert.equal(here.label, "");
  assert.equal(here.blightKnown, false);
  assert.equal(here.blight, null);
  const encoded = JSON.stringify(projected);
  assert.equal(encoded.includes("Unnamed yet"), false);
  assert.equal(encoded.includes("\"blight\":5"), false);
});

test("a public snapshot cannot carry hidden blight", () => {
  const delve = sampleDelve();
  delve.zones[3].blight = 8;
  delve.zones[3].label = "Hidden chamber";
  const state = normalizeState({
    delves: { [delve.id]: delve },
    activeDelveId: delve.id,
    crewId: "crew-1",
    supplyRequest: null,
  });
  const pub = projectState(state, 12);
  const encoded = JSON.stringify(pub);
  assert.equal(encoded.includes("Hidden chamber"), false);
  assert.equal(encoded.includes("\"blight\":8"), false);
  assert.equal(encoded.includes("A4"), false);
  assert.equal(pub.supplyTotal, 12);
  assert.equal(pub.delves[delve.id].zones.length, 1);
  assert.equal(pub.delves[delve.id].zones[0].coord, "A1");
});

test("supply claims pay what they can, refund changes, and track the group gap", () => {
  const first = applyClaim({
    actorId: "a",
    userId: "u1",
    actorName: "Ada",
    offered: 5,
    available: 2,
    requested: 6,
    claims: [],
  });
  assert.equal(first.spent, 2);
  assert.equal(first.delta, 2);
  assert.equal(first.personalShortfall, 3);
  assert.equal(first.groupSpent, 2);
  assert.equal(first.groupShortfall, 4);

  const raised = applyClaim({
    actorId: "a",
    actorName: "Ada",
    offered: 4,
    available: 0,
    requested: 6,
    claims: first.claims,
  });
  assert.equal(raised.spent, 2, "already-taken supply still counts toward the offer");
  assert.equal(raised.delta, 0);

  const refund = applyClaim({
    actorId: "a",
    actorName: "Ada",
    offered: 1,
    available: 0,
    requested: 6,
    claims: first.claims,
  });
  assert.equal(refund.spent, 1);
  assert.equal(refund.delta, -1);

  const covered = applyClaim({
    actorId: "b",
    actorName: "Bo",
    offered: 5,
    available: 9,
    requested: 6,
    claims: refund.claims,
  });
  assert.equal(covered.groupSpent, 6);
  assert.equal(covered.groupShortfall, 0);
  assert.equal(covered.personalShortfall, 0);
});

test("supply spends write the equipment quantity the sheet dots update", () => {
  const supply = {
    isSupply: true,
    type: "equipment",
    quantity: 5,
    fields: ["quantity", "weight", "carried"],
  };
  assert.equal(supplyQuantityPath(supply), "system.quantity");
  const spent = planSupplyChange(supply, 2);
  assert.equal(spent.ok, true);
  assert.deepEqual(spent.update, { "system.quantity": 3 });

  const refund = planSupplyChange({ ...supply, quantity: 3 }, -1);
  assert.equal(refund.ok, true);
  assert.equal(refund.quantity, 4);

  const short = planSupplyChange(supply, 9);
  assert.equal(short.ok, false);
  assert.equal(short.reason, "short");
  assert.equal(short.update, undefined);

  assert.equal(supplyQuantityPath({ isSupply: false, quantity: 5, fields: ["quantity"] }), null);
  assert.equal(supplyQuantityPath({ isSupply: true, fields: ["weight"] }), null);
  assert.equal(supplyQuantityPath({ isSupply: true, type: "supply", fields: [] }), null);
});

test("bad saved data is clamped instead of trusted", () => {
  const state = normalizeState({
    activeDelveId: "missing",
    crewId: "",
    delves: {
      dig: {
        name: "  Dig  ",
        depth: -4,
        marker: 9,
        zones: [{ blight: "nope", explored: 1 }, { blight: 2.8 }],
        party: [3],
      },
    },
    supplyRequest: {
      id: "req",
      requested: -2,
      status: "nope",
      claims: [{ actorId: "a", offered: 3, spent: 8 }],
    },
  });
  assert.equal(state.activeDelveId, null);
  assert.equal(state.crewId, null);
  const delve = state.delves.dig;
  assert.equal(delve.name, "Dig");
  assert.equal(delve.depth, 1);
  assert.equal(delve.marker, 0);
  assert.equal(delve.zones[0].blight, null);
  assert.equal(delve.zones[0].explored, true);
  assert.equal(formatCoord(delve.zones[0].col, delve.zones[0].row), "A1");
  assert.deepEqual(delve.party, ["3"]);
  assert.equal(state.supplyRequest.status, "open");
  assert.equal(state.supplyRequest.requested, 0);
  assert.equal(state.supplyRequest.claims[0].spent, 8);
  assert.equal(state.supplyRequest.claims[0].shortfall, 0);
});
