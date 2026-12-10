/**
 * GM delve panel. Edits the private journal state. Players never see this
 * window's hidden zones; saveState publishes a stripped copy for them.
 *
 * The selected tab and the map mode live on this instance so a re-render
 * does not jump back to the first tab.
 */

import { changeDelve, performBack, performMoveTo } from "../actions.mjs";
import {
  addZone,
  areConnected,
  connectZones,
  createDelve,
  disconnectZones,
  fairRemainingShare,
  firstOpenCell,
  formatCoord,
  layoutGrid,
  readBlight,
  removeZone,
  retreatIndex,
  toggleZoneFlag,
  zonePlaceParts,
} from "../model.mjs";
import { getState, saveState } from "../state.mjs";
import { closeRequest, openRequest, submitClaim } from "../supply.mjs";
import {
  crewActors,
  crewExplorers,
  explorerActors,
  explorerSupply,
  readCrewSupply,
  readHope,
  resolveCrew,
} from "../system.mjs";
import { SETTING_GM_POSITION } from "../constants.mjs";
import {
  editingText,
  notify,
  placePanel,
  readPanelPosition,
  restoreScroll,
  textBlock,
  writePanelPosition,
  zoneBlightText,
  zoneCellClass,
} from "../ui.mjs";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

const IGNORED_FIELDS = new Set([
  "newName",
  "newClass",
  "newDepth",
  "requestAmount",
  "recordAmount",
  "recordActorId",
  "connectTarget",
]);

const TABS = ["delve", "supply", "crew", "setup"];
const MODES = ["move", "edit", "reveal"];
const PANEL_ID = "gddt-gm-panel";

export class GmPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: PANEL_ID,
    tag: "form",
    classes: ["gddt", "gddt-gm"],
    position: { width: 680, height: 680 },
    window: {
      icon: "fa-solid fa-route",
      resizable: true,
      controls: [
        { icon: "fa-solid fa-eye", label: "GDDT.GM.Preview", action: "preview" },
      ],
    },
    actions: {
      showTab: GmPanel.onShowTab,
      mode: GmPanel.onMode,
      create: GmPanel.onCreate,
      delete: GmPanel.onDelete,
      cell: GmPanel.onCell,
      addZone: GmPanel.onAddZone,
      removeZone: GmPanel.onRemoveZone,
      connect: GmPanel.onConnect,
      disconnect: GmPanel.onDisconnect,
      moveTo: GmPanel.onMoveTo,
      back: GmPanel.onBack,
      jump: GmPanel.onJump,
      useCrew: GmPanel.onUseCrew,
      ask: GmPanel.onAsk,
      closeRequest: GmPanel.onCloseRequest,
      record: GmPanel.onRecord,
      spendFor: GmPanel.onSpendFor,
      toggleZone: GmPanel.onToggleZone,
      preview: GmPanel.onPreview,
    },
    form: {
      handler: GmPanel.onSubmit,
      submitOnChange: true,
      closeOnSubmit: false,
    },
  };

  static PARTS = {
    body: {
      template: "modules/great-dark-delve-tools/templates/gm-panel.hbs",
      scrollable: [""],
    },
  };

  /** @type {"delve"|"supply"|"crew"|"setup"} */
  tab = "delve";

  /** @type {"move"|"edit"|"reveal"} */
  mode = "move";

  /** @type {number|null} */
  selectedIndex = null;

  constructor(options = {}) {
    super(options);
    this.options.window.title = game.i18n.localize("GDDT.GM.Title");
    Object.assign(this.position, placePanel(readPanelPosition(SETTING_GM_POSITION), {
      width: 680,
      height: Math.min(680, Math.max(520, window.innerHeight - 120)),
    }));
  }

  /** @override */
  _onRender(context, options) {
    super._onRender?.(context, options);
    restoreScroll(this, ".window-content");
    restoreScroll(this, ".gddt-map");
  }

  /** @override */
  _onPosition(position) {
    super._onPosition?.(position);
    clearTimeout(this._positionTimer);
    this._positionTimer = setTimeout(() => writePanelPosition(SETTING_GM_POSITION, this.position), 200);
  }

  /** @override */
  _onClose(options) {
    clearTimeout(this._positionTimer);
    writePanelPosition(SETTING_GM_POSITION, this.position);
    return super._onClose?.(options);
  }

  /**
   * @returns {Promise<GmPanel>}
   */
  static async open() {
    const existing = foundry.applications.instances?.get(PANEL_ID);
    if (existing) {
      await existing.render({ force: true });
      existing.bringToFront?.();
      return existing;
    }
    return new GmPanel().render({ force: true });
  }

  static refresh() {
    const app = foundry.applications.instances?.get(PANEL_ID);
    if (!app?.rendered || editingText(app)) return;
    app.render();
  }

  /**
   * @override
   */
  async _prepareContext() {
    const state = getState();
    const crews = crewActors();
    const crew = resolveCrew(state);
    const supply = readCrewSupply(crew);
    const delve = state.delves[state.activeDelveId] ?? null;
    const explorers = explorerActors();
    const party = new Set(delve?.party ?? []);
    const hopeActors = delve?.party?.length
      ? delve.party.map((id) => game.actors.get(id)).filter(Boolean)
      : crewExplorers(crew);
    const hopes = hopeActors.map(hopeEntry);
    const hopeKnown = hopes.filter((entry) => entry.known);
    const request = state.supplyRequest;
    const groupSpent = request?.claims.reduce((sum, claim) => sum + claim.spent, 0) ?? 0;
    const tab = TABS.includes(this.tab) ? this.tab : "delve";
    const mode = MODES.includes(this.mode) ? this.mode : "move";
    this.tab = tab;
    this.mode = mode;
    const dash = game.i18n.localize("GDDT.GM.Dash");
    const here = delve?.zones?.[delve.marker] ?? null;

    return {
      tabDelve: tab === "delve",
      tabSupply: tab === "supply",
      tabCrew: tab === "crew",
      tabSetup: tab === "setup",
      modeMove: mode === "move",
      modeEdit: mode === "edit",
      modeReveal: mode === "reveal",
      modeHint: game.i18n.localize(mode === "edit"
        ? "GDDT.GM.HintEdit"
        : mode === "reveal"
          ? "GDDT.GM.HintReveal"
          : "GDDT.GM.HintMove"),
      status: {
        delve: delve?.name || game.i18n.localize("GDDT.GM.NoDelve"),
        delveNote: delve?.delveClass || "",
        position: here ? formatCoord(here.col, here.row) : dash,
        positionNote: here?.label || "",
        supply: crew ? String(supply.total) : dash,
        supplyNote: crew?.name || game.i18n.localize("GDDT.GM.NoCrewShort"),
        hope: hopeKnown.length
          ? String(hopeKnown.reduce((sum, entry) => sum + entry.value, 0))
          : dash,
        hopeNote: hopeKnown.length ? game.i18n.localize("GDDT.GM.HopeParty") : "",
      },
      crews: crews.map((actor) => ({
        id: actor.id,
        name: actor.name,
        selected: actor.id === crew?.id,
      })),
      crewChosen: Boolean(crew),
      crewName: crew?.name || "",
      supplyTotal: supply.total,
      hasMembers: supply.members.length > 0,
      members: supply.members.map((member) => game.i18n.format("GDDT.GM.MemberLine", member)),
      hopes,
      hasHopes: hopes.length > 0,
      delves: Object.values(state.delves).map((entry) => ({
        id: entry.id,
        name: entry.name || game.i18n.localize("GDDT.GM.Unnamed"),
        selected: entry.id === state.activeDelveId,
      })),
      delve: delve ? this.delveContext(delve, explorers, party, mode) : null,
      request: request ? requestContext(request, groupSpent) : null,
      recordActors: explorers.map((actor) => ({
        id: actor.id,
        name: actor.name,
        suggested: request?.status === "open"
          ? fairRemainingShare({
            requested: request.requested,
            groupSpent,
            holders: request.holders || explorers.length,
            held: explorerSupply(actor),
          })
          : 0,
      })),
    };
  }

  /**
   * @param {import("../model.mjs").Delve} delve
   * @param {Actor[]} explorers
   * @param {Set<string>} party
   * @param {"move"|"edit"|"reveal"} mode
   */
  delveContext(delve, explorers, party, mode) {
    const selectedIndex = Number.isInteger(this.selectedIndex) && delve.zones[this.selectedIndex]
      ? this.selectedIndex
      : delve.marker;
    const grid = layoutGrid(delve.zones, {
      pad: mode === "edit" ? 1 : 0,
      currentIndex: delve.marker,
      markReachable: mode === "move",
    });
    const here = delve.zones[delve.marker];
    const linked = new Set(here?.connections ?? []);
    const selected = delve.zones[selectedIndex];
    const backIndex = retreatIndex(delve);
    const others = delve.zones
      .map((zone, index) => ({ zone, index }))
      .filter(({ index }) => index !== selectedIndex);
    return {
      name: delve.name,
      delveClass: delve.delveClass,
      zoneCount: game.i18n.format("GDDT.GM.ZoneCount", { count: delve.zones.length }),
      map: presentMap(grid, selectedIndex, (cell) => gmCellLabel(cell), mode === "edit"),
      selected: selected ? {
        index: selectedIndex,
        title: game.i18n.format("GDDT.GM.Selected", { coord: formatCoord(selected.col, selected.row) }),
        label: selected.label,
        blight: selected.blight ?? "",
        explored: selected.explored === true,
        revealed: selected.revealed === true,
        blightRevealed: selected.blightRevealed === true,
        summary: game.i18n.format("GDDT.GM.ZoneSummary", {
          blight: selected.blight == null
            ? game.i18n.localize("GDDT.GM.BlightBlank")
            : String(selected.blight),
          links: linkList(delve, selected) || game.i18n.localize("GDDT.GM.NoLinks"),
          label: selected.label || game.i18n.localize("GDDT.GM.NoLabel"),
        }),
        links: others
          .filter(({ zone }) => selected.connections.includes(zone.id))
          .map(({ zone, index }) => ({
            index,
            coord: formatCoord(zone.col, zone.row),
            label: zone.label,
            unlink: game.i18n.format("GDDT.GM.Unlink", { coord: formatCoord(zone.col, zone.row) }),
          })),
        unlinked: others
          .filter(({ zone }) => !selected.connections.includes(zone.id))
          .map(({ zone, index }) => ({
            index,
            coord: formatCoord(zone.col, zone.row),
            label: zone.label,
          })),
        canJump: selectedIndex !== delve.marker && !areConnected(delve, delve.marker, selectedIndex),
        canRemove: delve.zones.length > 1,
      } : null,
      moves: delve.zones.flatMap((zone, index) => (
        index === delve.marker || !linked.has(zone.id) ? [] : [{
          index,
          arrow: moveArrow(here, zone),
          coord: formatCoord(zone.col, zone.row),
          label: zone.label,
        }]
      )),
      back: backIndex == null ? null : {
      place: placeOf(delve.zones[backIndex]),
      label: game.i18n.format("GDDT.GM.BackTo", { place: placeOf(delve.zones[backIndex]) }),
    },
      hasMoves: linked.size > 0 || backIndex != null,
      explorers: explorers.map((actor) => {
        const hope = hopeEntry(actor);
        return {
          id: actor.id,
          name: actor.name,
          included: party.has(actor.id),
          text: hope.text,
          dots: hope.dots,
          empty: hope.empty,
        };
      }),
      noExplorers: explorers.length === 0,
    };
  }

  /**
   * @this {GmPanel}
   */
  static async onSubmit(event, form) {
    const name = event.target?.getAttribute?.("name") ?? "";
    if (IGNORED_FIELDS.has(name) || name.startsWith("spend-")) return;
    const state = getState();
    if (name === "activeDelveId") {
      state.activeDelveId = form.elements.activeDelveId?.value || null;
      this.selectedIndex = null;
      await saveState(state);
      await this.render();
      return;
    }
    if (name === "crewId") {
      state.crewId = form.elements.crewId?.value || null;
      await saveState(state);
      await this.render();
      return;
    }
    const current = state.delves[state.activeDelveId];
    if (!current) return;
    if (name === "delveName" && !String(form.elements.delveName?.value ?? "").trim()) {
      notify("warn", "GDDT.Warn.NeedName");
    }
    state.delves[current.id] = readDelveForm(form, current);
    await saveState(state);
    await this.render();
  }

  /** @this {GmPanel} */
  static async onShowTab(_event, target) {
    const tab = target?.dataset?.tab;
    if (!TABS.includes(tab)) return;
    await persistForm(this);
    this.tab = tab;
    await this.render();
  }

  /** @this {GmPanel} */
  static async onMode(_event, target) {
    const mode = target?.dataset?.mode;
    if (!MODES.includes(mode)) return;
    await persistForm(this);
    this.mode = mode;
    await this.render();
  }

  /**
   * @this {GmPanel}
   */
  static async onCreate() {
    const name = fieldValue(this.element, "newName");
    const delveClass = fieldValue(this.element, "newClass");
    const depth = fieldValue(this.element, "newDepth");
    await persistForm(this);
    if (!name.trim()) {
      notify("warn", "GDDT.Warn.NeedName");
      return;
    }
    const delve = createDelve({
      name,
      delveClass,
      depth,
    }, () => foundry.utils.randomID());
    const state = getState();
    const crew = resolveCrew(state);
    if (crew) delve.party = crewExplorers(crew).map((actor) => actor.id);
    state.delves[delve.id] = delve;
    state.activeDelveId = delve.id;
    await saveState(state);
    this.tab = "delve";
    this.mode = "move";
    this.selectedIndex = 0;
    await this.render();
  }

  /**
   * @this {GmPanel}
   */
  static async onDelete() {
    await persistForm(this);
    const state = getState();
    const delve = state.delves[state.activeDelveId];
    if (!delve) return;
    const yes = await DialogV2.confirm({
      window: { title: game.i18n.localize("GDDT.GM.Delete") },
      content: textBlock(game.i18n.format("GDDT.GM.DeleteConfirm", {
        name: delve.name || game.i18n.localize("GDDT.GM.Unnamed"),
      })),
      rejectClose: false,
      modal: true,
    });
    if (!yes) return;
    delete state.delves[delve.id];
    state.activeDelveId = Object.keys(state.delves)[0] ?? null;
    if (state.supplyRequest?.delveId === delve.id) state.supplyRequest.delveId = null;
    await saveState(state);
    this.selectedIndex = null;
    await this.render();
  }

  /** @this {GmPanel} */
  static async onCell(_event, target) {
    const raw = target?.dataset?.index;
    const hasZone = raw !== undefined && raw !== "";
    const index = hasZone ? Number(raw) : null;
    const col = Number(target?.dataset?.col);
    const row = Number(target?.dataset?.row);
    await persistForm(this);
    if (!hasZone) {
      if (this.mode !== "edit") return;
      const result = await changeDelve((delve) => addZone(delve, { col, row }, () => foundry.utils.randomID()));
      if (result?.ok) {
        this.selectedIndex = result.delve.zones.findIndex((zone) => zone.id === result.zoneId);
      }
      await this.render();
      return;
    }
    if (this.mode === "reveal") {
      await changeDelve((delve) => ({ ok: true, delve: toggleZoneFlag(delve, index, "revealed") }));
      this.selectedIndex = index;
      await this.render();
      return;
    }
    if (this.mode === "move") {
      const state = getState();
      const delve = state.delves[state.activeDelveId];
      if (delve && index !== delve.marker && areConnected(delve, delve.marker, index)) {
        const result = await performMoveTo(index);
        if (result?.ok) this.selectedIndex = result.to;
        await this.render();
        return;
      }
    }
    this.selectedIndex = index;
    await this.render();
  }

  /** @this {GmPanel} */
  static async onAddZone() {
    await persistForm(this);
    const selectedIndex = this.selectedIndex;
    const result = await changeDelve((delve) => {
      const origin = delve.zones[Number.isInteger(selectedIndex) ? selectedIndex : delve.marker]
        ?? delve.zones[delve.marker];
      const spot = firstOpenCell(delve.zones, origin);
      if (!spot) return { ok: false, reason: "full" };
      return addZone(delve, spot, () => foundry.utils.randomID());
    });
    if (result?.ok) {
      this.mode = "edit";
      this.selectedIndex = result.delve.zones.findIndex((zone) => zone.id === result.zoneId);
    }
    await this.render();
  }

  /** @this {GmPanel} */
  static async onRemoveZone(_event, target) {
    const index = Number(target?.dataset?.index);
    await persistForm(this);
    const state = getState();
    const zone = state.delves[state.activeDelveId]?.zones?.[index];
    if (!zone) return;
    const yes = await DialogV2.confirm({
      window: { title: game.i18n.localize("GDDT.GM.RemoveZone") },
      content: textBlock(game.i18n.format("GDDT.GM.RemoveConfirm", { place: placeOf(zone) })),
      rejectClose: false,
      modal: true,
    });
    if (!yes) return;
    const result = await changeDelve((current) => removeZone(current, index));
    if (result?.ok) this.selectedIndex = result.delve.marker;
    await this.render();
  }

  /** @this {GmPanel} */
  static async onConnect() {
    await persistForm(this);
    const target = fieldValue(this.element, "connectTarget");
    const selected = this.selectedIndex;
    if (target === "" || !Number.isInteger(selected)) return;
    await changeDelve((delve) => connectZones(delve, selected, target));
    await this.render();
  }

  /** @this {GmPanel} */
  static async onDisconnect(_event, target) {
    await persistForm(this);
    const other = target?.dataset?.index;
    const selected = this.selectedIndex;
    if (other == null || !Number.isInteger(selected)) return;
    await changeDelve((delve) => disconnectZones(delve, selected, other));
    await this.render();
  }

  /** @this {GmPanel} */
  static async onMoveTo(_event, target) {
    const index = Number(target?.dataset?.index);
    await persistForm(this);
    const result = await performMoveTo(index);
    if (result?.ok) this.selectedIndex = result.to;
    await this.render();
  }

  /** @this {GmPanel} */
  static async onBack() {
    await persistForm(this);
    const result = await performBack();
    if (result?.ok) this.selectedIndex = result.to;
    await this.render();
  }

  /** @this {GmPanel} */
  static async onJump(_event, target) {
    const index = Number(target?.dataset?.index);
    await persistForm(this);
    const state = getState();
    const zone = state.delves[state.activeDelveId]?.zones?.[index];
    if (!zone) return;
    const yes = await DialogV2.confirm({
      window: { title: game.i18n.localize("GDDT.GM.Jump") },
      content: textBlock(game.i18n.format("GDDT.GM.JumpConfirm", { place: placeOf(zone) })),
      rejectClose: false,
      modal: true,
    });
    if (!yes) return;
    const result = await performMoveTo(index, { jump: true });
    if (result?.ok) this.selectedIndex = result.to;
    await this.render();
  }

  /** @this {GmPanel} */
  static async onUseCrew() {
    await persistForm(this);
    const state = getState();
    const delve = state.delves[state.activeDelveId];
    if (!delve) {
      notify("warn", "GDDT.Warn.NoDelve");
      return;
    }
    const crew = resolveCrew(state);
    if (!crew) {
      notify("warn", "GDDT.Warn.NoCrew");
      return;
    }
    delve.party = crewExplorers(crew).map((actor) => actor.id);
    if (!delve.party.length) notify("warn", "GDDT.Warn.CrewEmpty");
    await saveState(state);
    await this.render();
  }

  /** @this {GmPanel} */
  static async onAsk() {
    const amount = fieldValue(this.element, "requestAmount");
    await persistForm(this);
    await openRequest(amount, getState().activeDelveId);
    await this.render();
  }

  /** @this {GmPanel} */
  static async onCloseRequest() {
    await persistForm(this);
    await closeRequest();
    await this.render();
  }

  /** @this {GmPanel} */
  static async onToggleZone(_event, target) {
    const index = Number(target?.dataset?.index);
    const flag = target?.dataset?.flag;
    await persistForm(this);
    await changeDelve((delve) => ({ ok: true, delve: toggleZoneFlag(delve, index, flag) }));
    await this.render();
  }

  static async onSpendFor(_event, target) {
    const actorId = target?.dataset?.actorId;
    const offered = fieldValue(this.element, `spend-${actorId}`);
    await persistForm(this);
    const actor = game.actors.get(actorId);
    if (!actor) {
      notify("warn", "GDDT.Warn.NoActor");
      return;
    }
    await submitClaim({
      actorId: actor.id,
      userId: game.user.id,
      actorName: actor.name,
      offered,
      manual: true,
    });
  }

  static async onRecord() {
    const actorId = fieldValue(this.element, "recordActorId");
    const offered = fieldValue(this.element, "recordAmount");
    await persistForm(this);
    const actor = game.actors.get(actorId);
    if (!actor) {
      notify("warn", "GDDT.Warn.NoActor");
      return;
    }
    await submitClaim({
      actorId: actor.id,
      userId: game.user.id,
      actorName: actor.name,
      offered,
      manual: true,
    });
  }

  /** @this {GmPanel} */
  static async onPreview() {
    const { PlayerView } = await import("./player-view.mjs");
    return PlayerView.open();
  }
}

/**
 * @param {GmPanel} app
 * @returns {Promise<import("../model.mjs").ModuleState>}
 */
async function persistForm(app) {
  const state = getState();
  const delve = state.delves[state.activeDelveId];
  if (delve && app.element) {
    const edited = readDelveForm(app.element, delve);
    state.delves[edited.id] = edited;
    const crewValue = app.element.querySelector("[name='crewId']")?.value;
    if (crewValue !== undefined) state.crewId = crewValue || null;
    await saveState(state);
  }
  return getState();
}

/**
 * @param {HTMLElement} form
 * @param {import("../model.mjs").Delve} delve
 * @returns {import("../model.mjs").Delve}
 */
function readDelveForm(form, delve) {
  const next = {
    ...delve,
    zones: delve.zones.map((zone) => ({ ...zone, connections: [...zone.connections] })),
    history: [...(delve.history ?? [])],
    party: [...(delve.party ?? [])],
  };
  const nameInput = form.querySelector("[name='delveName']");
  if (nameInput && nameInput.value.trim()) next.name = nameInput.value.trim();
  const classInput = form.querySelector("[name='delveClass']");
  if (classInput) next.delveClass = classInput.value.trim();
  const partyBoxes = [...form.querySelectorAll("input[name='party']")];
  if (partyBoxes.length) {
    next.party = partyBoxes.filter((box) => box.checked).map((box) => box.value);
  }
  const zoneIndex = form.querySelector("[name='zoneIndex']");
  if (zoneIndex && next.zones[Number(zoneIndex.value)]) {
    const index = Number(zoneIndex.value);
    const label = form.querySelector("[name='zoneLabel']");
    const blight = form.querySelector("[name='zoneBlight']");
    next.zones[index] = {
      ...next.zones[index],
      label: label ? label.value : next.zones[index].label,
      blight: blight ? readBlight(blight.value) : next.zones[index].blight,
    };
  }
  return next;
}

/**
 * @param {HTMLElement} root
 * @param {string} name
 * @returns {string}
 */
function fieldValue(root, name) {
  const element = root?.querySelector(`[name="${name}"]`);
  return element?.value ?? "";
}

/**
 * @param {import("../model.mjs").SupplyRequest} request
 * @param {number} groupSpent
 */
function requestContext(request, groupSpent) {
  const percent = request.requested > 0
    ? Math.min(100, Math.round((groupSpent / request.requested) * 100))
    : 0;
  return {
    isOpen: request.status === "open",
    requested: request.requested,
    groupSpent,
    groupShortfall: Math.max(0, request.requested - groupSpent),
    percent,
    covered: request.requested > 0 && groupSpent >= request.requested,
    hasLines: request.claims.length > 0,
    lines: request.claims.map((claim) => game.i18n.format(
      claim.shortfall > 0 ? "GDDT.Supply.ClaimLineShort" : "GDDT.Supply.ClaimLine",
      claim,
    )),
  };
}

/**
 * @param {Actor} actor
 */
function hopeEntry(actor) {
  const hope = readHope(actor);
  const dots = [];
  if (hope && hope.max > 0 && hope.max <= 8) {
    for (let index = 0; index < hope.max; index += 1) {
      dots.push({ filled: index < hope.value });
    }
  }
  return {
    known: Boolean(hope),
    value: hope?.value ?? 0,
    text: hope
      ? game.i18n.format("GDDT.GM.HopeValue", hope)
      : game.i18n.localize("GDDT.GM.HopeUnknown"),
    dots,
    empty: !hope || hope.value <= 0,
    line: game.i18n.format("GDDT.GM.HopeLine", {
      name: actor.name,
      text: hope
        ? game.i18n.format("GDDT.GM.HopeValue", hope)
        : game.i18n.localize("GDDT.GM.HopeUnknown"),
    }),
  };
}

/**
 * @param {ReturnType<typeof layoutGrid>} grid
 * @param {number} selectedIndex
 * @param {(cell: object) => string} labelFor
 */
function presentMap(grid, selectedIndex, labelFor, editable = false) {
  return {
    ...grid,
    rows: grid.rows.map((row) => ({
      label: row.label,
      cells: row.cells.map((cell) => ({
        ...cell,
        hasZone: cell.index != null,
        editable,
        className: zoneCellClass(cell, selectedIndex),
        blightText: zoneBlightText(cell),
        aria: labelFor(cell),
        selected: cell.index != null && cell.index === selectedIndex,
      })),
    })),
  };
}

/**
 * @param {{ empty?: boolean, coord?: string, label?: string, current?: boolean, explored?: boolean }} cell
 */
function gmCellLabel(cell) {
  if (cell.empty) return game.i18n.format("GDDT.GM.EmptyCell", { coord: cell.coord });
  let state = game.i18n.localize("GDDT.GM.Unexplored");
  if (cell.current) state = game.i18n.localize("GDDT.GM.Current");
  else if (cell.explored) state = game.i18n.localize("GDDT.GM.Explored");
  return game.i18n.format("GDDT.GM.ZoneAt", {
    coord: cell.coord,
    label: cell.label || game.i18n.localize("GDDT.GM.NoLabel"),
    state,
  });
}

/**
 * @param {import("../model.mjs").DelveZone|undefined} zone
 * @returns {string}
 */
function placeOf(zone) {
  const parts = zonePlaceParts(zone);
  if (!parts.label) return parts.coord;
  return game.i18n.format("GDDT.Chat.PlaceNamed", parts);
}

/**
 * @param {import("../model.mjs").Delve} delve
 * @param {import("../model.mjs").DelveZone} zone
 */
function linkList(delve, zone) {
  return delve.zones
    .filter((other) => zone.connections.includes(other.id))
    .map((other) => formatCoord(other.col, other.row))
    .join(", ");
}

/**
 * @param {import("../model.mjs").DelveZone|undefined} from
 * @param {import("../model.mjs").DelveZone|undefined} to
 * @returns {string}
 */
function moveArrow(from, to) {
  if (!from || !to) return "·";
  const col = to.col - from.col;
  const row = to.row - from.row;
  if (Math.abs(row) > Math.abs(col)) return row < 0 ? "↑" : "↓";
  if (col < 0) return "←";
  if (col > 0) return "→";
  return "·";
}
