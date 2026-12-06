import assert from "node:assert/strict";
import test from "node:test";
import {
  applyClaim,
  arrivalPhrase,
  createDelve,
  fairRemainingShare,
  flagOn,
  moveDelve,
  orderByCharacter,
  normalizeState,
  planSupplyChange,
  projectDelve,
  projectState,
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

test("a new delve starts on explored ground and hides the rest", () => {
  const delve = sampleDelve();
  assert.equal(delve.depth, 4);
  assert.equal(delve.marker, 0);
  assert.equal(delve.zones[0].explored, true);
  assert.equal(delve.zones[1].explored, false);
  assert.equal(delve.zones[0].blight, null);

  const visible = projectDelve(delve);
  assert.equal(visible.zones.length, 1);
  assert.equal(visible.zones[0].current, true);
  assert.equal(visible.zones[0].blightKnown, true);
  assert.equal(visible.zones[0].blight, null);
});

test("advancing does not mark ground the crew has not entered", () => {
  const delve = sampleDelve();
  const moved = moveDelve(delve, 1);
  assert.equal(moved.ok, true);
  assert.equal(moved.delve.marker, 1);
  assert.equal(moved.delve.zones[0].explored, true);
  assert.equal(moved.delve.zones[1].explored, true);
  assert.equal(moved.delve.zones[2].explored, false);
  assert.equal(moved.delve.zones[3].explored, false);
});

test("a zone flag toggle does not change the other zones", () => {
  const delve = sampleDelve();
  const toggled = toggleZoneFlag(delve, 2, "explored");
  assert.equal(toggled.zones[0].explored, true);
  assert.equal(toggled.zones[1].explored, false);
  assert.equal(toggled.zones[2].explored, true);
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

test("the crew cannot walk off either end of the delve", () => {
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
  assert.equal(back.delve.marker, 0);
  assert.equal(back.delve.zones[0].explored, true);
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

  const shorter = resizeDepth(longer, 1);
  assert.equal(shorter.depth, 1);
  assert.equal(shorter.marker, 0);
  assert.equal(shorter.zones.length, 1);

  assert.equal(resizeDepth(delve, 0).depth, 1);
  assert.equal(resizeDepth(delve, 500).depth, 100);
});

test("players do not receive unexplored zones or their blight", () => {
  const delve = sampleDelve();
  delve.zones[0].blight = 1;
  delve.zones[0].label = "Mouth";
  delve.zones[2].blight = 7;
  delve.zones[2].label = "Secret";
  delve.marker = 0;

  const projected = projectDelve(delve);
  assert.equal(projected.zones.length, 1);
  assert.equal(projected.zones[0].label, "Mouth");
  assert.equal(JSON.stringify(projected).includes("Secret"), false);
  assert.equal(JSON.stringify(projected).includes("7"), false);

  delve.zones[2].revealed = true;
  const revealed = projectDelve(delve);
  const secret = revealed.zones.find((zone) => zone.label === "Secret");
  assert.ok(secret);
  assert.equal(secret.blightKnown, false);
  assert.equal(secret.blight, null);

  delve.zones[2].blightRevealed = true;
  const blightShown = projectDelve(delve);
  assert.equal(blightShown.zones.find((zone) => zone.label === "Secret").blight, 7);
});

test("the current zone is visible even before it is explored, without its blight", () => {
  const delve = sampleDelve();
  delve.marker = 2;
  delve.zones[2].blight = 5;
  delve.zones[2].explored = false;
  const projected = projectDelve(delve);
  assert.equal(projected.zones.length, 2);
  const here = projected.zones.find((zone) => zone.current);
  assert.equal(here.identified, false);
  assert.equal(here.blightKnown, false);
  assert.equal(here.blight, null);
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
  assert.equal(pub.supplyTotal, 12);
  assert.equal(pub.delves[delve.id].zones.length, 1);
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
  assert.deepEqual(delve.party, ["3"]);
  assert.equal(state.supplyRequest.status, "open");
  assert.equal(state.supplyRequest.requested, 0);
  assert.equal(state.supplyRequest.claims[0].spent, 8);
  assert.equal(state.supplyRequest.claims[0].shortfall, 0);
});
