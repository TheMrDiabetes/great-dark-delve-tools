/**
 * GM delve panel. Edits the private journal state. Players never see this
 * window's hidden zones; saveState publishes a stripped copy for them.
 */

import { performMove } from "../actions.mjs";
import { createDelve, fairRemainingShare, readBlight, resizeDepth, toggleZoneFlag } from "../model.mjs";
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
import { clampWindow, editingText, notify, textBlock } from "../ui.mjs";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

const IGNORED_FIELDS = new Set([
  "newName",
  "newClass",
  "newDepth",
  "requestAmount",
  "recordAmount",
  "recordActorId",
]);

const PANEL_ID = "gddt-gm-panel";

export class GmPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: PANEL_ID,
    tag: "form",
    classes: ["gddt", "gddt-gm"],
    position: { width: 580, height: 700 },
    window: {
      icon: "fa-solid fa-route",
      resizable: true,
      controls: [
        { icon: "fa-solid fa-eye", label: "GDDT.GM.Preview", action: "preview" },
      ],
    },
    actions: {
      create: GmPanel.onCreate,
      delete: GmPanel.onDelete,
      advance: GmPanel.onAdvance,
      retreat: GmPanel.onRetreat,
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

  constructor(options = {}) {
    super(options);
    this.options.window.title = game.i18n.localize("GDDT.GM.Title");
  }

  /** @override */
  _onRender(context, options) {
    super._onRender?.(context, options);
    clampWindow(this);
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
    const request = state.supplyRequest;
    const groupSpent = request?.claims.reduce((sum, claim) => sum + claim.spent, 0) ?? 0;

    return {
      crews: crews.map((actor) => ({
        id: actor.id,
        name: actor.name,
        selected: actor.id === crew?.id,
      })),
      crewChosen: Boolean(crew),
      supplyTotal: supply.total,
      hasMembers: supply.members.length > 0,
      members: supply.members.map((member) => game.i18n.format("GDDT.GM.MemberLine", member)),
      hopes: hopeActors.map((actor) => {
        const hope = readHope(actor);
        const text = hope
          ? game.i18n.format("GDDT.GM.HopeValue", hope)
          : game.i18n.localize("GDDT.GM.HopeUnknown");
        return {
          line: game.i18n.format("GDDT.GM.HopeLine", { name: actor.name, text }),
          empty: !hope || hope.value <= 0,
        };
      }),
      hasHopes: hopeActors.length > 0,
      delves: Object.values(state.delves).map((entry) => ({
        id: entry.id,
        name: entry.name || game.i18n.localize("GDDT.GM.Unnamed"),
        selected: entry.id === state.activeDelveId,
      })),
      delve: delve ? {
        name: delve.name,
        delveClass: delve.delveClass,
        depth: delve.depth,
        markerText: game.i18n.format("GDDT.GM.MarkerAt", {
          current: delve.marker + 1,
          depth: delve.depth,
        }),
        atStart: delve.marker <= 0,
        atEnd: delve.marker >= delve.zones.length - 1,
        zones: delve.zones.map((zone, index) => ({
          index,
          number: index + 1,
          heading: game.i18n.format("GDDT.GM.Zone", { number: index + 1 }),
          label: zone.label,
          blight: zone.blight ?? "",
          isExplored: zone.explored === true,
          isRevealed: zone.revealed === true,
          isBlightRevealed: zone.blightRevealed === true,
          current: index === delve.marker,
        })),
        explorers: explorers.map((actor) => ({
          id: actor.id,
          name: actor.name,
          included: party.has(actor.id),
        })),
        noExplorers: explorers.length === 0,
      } : null,
      request: request ? {
        isOpen: request.status === "open",
        requested: request.requested,
        groupSpent,
        groupShortfall: Math.max(0, request.requested - groupSpent),
        hasLines: request.claims.length > 0,
        lines: request.claims.map((claim) => game.i18n.format(
          claim.shortfall > 0 ? "GDDT.Supply.ClaimLineShort" : "GDDT.Supply.ClaimLine",
          claim,
        )),
      } : null,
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
   * @this {GmPanel}
   */
  static async onSubmit(event, form) {
    const name = event.target?.getAttribute?.("name") ?? "";
    if (IGNORED_FIELDS.has(name) || name.startsWith("spend-")) return;
    const state = getState();
    if (name === "activeDelveId") {
      state.activeDelveId = form.elements.activeDelveId?.value || null;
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
    const edited = readDelveForm(form, current);
    if (!edited.name) {
      notify("warn", "GDDT.Warn.NeedName");
      edited.name = current.name;
    }
    state.delves[edited.id] = edited;
    await saveState(state);
    if (name === "depth") await this.render();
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
    await this.render();
  }

  /** @this {GmPanel} */
  static onAdvance() {
    return this.move(1);
  }

  /** @this {GmPanel} */
  static onRetreat() {
    return this.move(-1);
  }

  /**
   * @param {number} direction
   */
  async move(direction) {
    await persistForm(this);
    await performMove(direction);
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
    const state = getState();
    const delve = state.delves[state.activeDelveId];
    if (!delve || !Number.isInteger(index)) return;
    state.delves[delve.id] = toggleZoneFlag(delve, index, flag);
    await saveState(state);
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
 * Write whatever is currently on the panel before a button action, so a
 * blight level that has not blurred yet is not lost.
 * @param {GmPanel} app
 * @returns {Promise<import("../model.mjs").ModuleState>}
 */
async function persistForm(app) {
  const state = getState();
  const delve = state.delves[state.activeDelveId];
  if (delve && app.element) {
    const edited = readDelveForm(app.element, delve);
    if (!edited.name) edited.name = delve.name;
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
  const zones = delve.zones.map((zone, index) => ({
    ...zone,
    label: fieldValue(form, `zoneLabel-${index}`),
    blight: readBlight(fieldValue(form, `zoneBlight-${index}`)),
  }));
  const party = [...form.querySelectorAll("input[name='party']:checked")].map((box) => box.value);
  let next = {
    ...delve,
    name: fieldValue(form, "delveName").trim(),
    delveClass: fieldValue(form, "delveClass").trim(),
    zones,
    party,
  };
  const depth = Number(fieldValue(form, "depth"));
  if (Number.isFinite(depth) && depth !== delve.depth) next = resizeDepth(next, depth);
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

