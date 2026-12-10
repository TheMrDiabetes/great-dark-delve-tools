/**
 * Read-only window for players. It renders the published snapshot only,
 * never the GM journal, so unexplored zones and hidden blight are absent
 * even if someone inspects this app's data.
 */

import { SETTING_PLAYER_POSITION } from "../constants.mjs";
import { layoutGrid } from "../model.mjs";
import { getPublic } from "../state.mjs";
import { explorersForUser, readHope } from "../system.mjs";
import {
  placePanel,
  readPanelPosition,
  restoreScroll,
  writePanelPosition,
  zoneBlightText,
  zoneCellClass,
} from "../ui.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const VIEW_ID = "gddt-player-view";

export class PlayerView extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: VIEW_ID,
    classes: ["gddt", "gddt-player"],
    position: { width: 560, height: 640 },
    window: {
      icon: "fa-solid fa-route",
      resizable: true,
    },
    actions: {
      offer: PlayerView.onOffer,
    },
  };

  static PARTS = {
    body: {
      template: "modules/great-dark-delve-tools/templates/player-view.hbs",
      scrollable: [""],
    },
  };

  constructor(options = {}) {
    super(options);
    this.options.window.title = game.i18n.localize("GDDT.Player.Title");
    Object.assign(this.position, placePanel(readPanelPosition(SETTING_PLAYER_POSITION), {
      width: 560,
      height: Math.min(640, Math.max(480, window.innerHeight - 120)),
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
    this._positionTimer = setTimeout(() => writePanelPosition(SETTING_PLAYER_POSITION, this.position), 200);
  }

  /** @override */
  _onClose(options) {
    clearTimeout(this._positionTimer);
    writePanelPosition(SETTING_PLAYER_POSITION, this.position);
    return super._onClose?.(options);
  }

  /**
   * @returns {Promise<PlayerView>}
   */
  static async open() {
    const existing = foundry.applications.instances?.get(VIEW_ID);
    if (existing) {
      await existing.render({ force: true });
      existing.bringToFront?.();
      return existing;
    }
    return new PlayerView().render({ force: true });
  }

  static refresh() {
    const app = foundry.applications.instances?.get(VIEW_ID);
    if (app?.rendered) app.render();
  }

  /**
   * @override
   */
  async _prepareContext() {
    const pub = getPublic();
    const delve = pub.delves?.[pub.activeDelveId] ?? null;
    const owned = explorersForUser();
    const request = pub.supplyRequest ?? null;
    const claims = request?.claims ?? [];
    const groupSpent = claims.reduce((sum, claim) => sum + (Number(claim.spent) || 0), 0);
    const hopes = owned.map((actor) => {
      const hope = readHope(actor);
      const dots = [];
      if (hope && hope.max > 0 && hope.max <= 8) {
        for (let index = 0; index < hope.max; index += 1) dots.push({ filled: index < hope.value });
      }
      const text = hope
        ? game.i18n.format("GDDT.GM.HopeValue", hope)
        : game.i18n.localize("GDDT.Player.HopeUnknown");
      return {
        name: actor.name,
        known: Boolean(hope),
        value: hope?.value ?? 0,
        text,
        dots,
        line: game.i18n.format("GDDT.GM.HopeLine", {
          name: actor.name,
          text,
        }),
        empty: !hope || hope.value <= 0,
      };
    });
    const dash = game.i18n.localize("GDDT.GM.Dash");
    const primary = hopes[0] ?? null;
    const presented = delve ? presentDelve(delve) : null;
    return {
      status: presented ? {
        delve: delve.name || game.i18n.localize("GDDT.GM.Unnamed"),
        delveNote: delve.delveClass
          ? game.i18n.format("GDDT.Player.Class", { delveClass: delve.delveClass })
          : "",
        position: presented.position,
        positionNote: presented.positionNote,
        supply: String(pub.supplyTotal ?? 0),
        hope: primary?.known ? primary.text : dash,
        hopeNote: primary?.name || "",
        dots: primary?.dots ?? [],
      } : {
        delve: game.i18n.localize("GDDT.Player.NoDelve"),
        delveNote: "",
        position: dash,
        positionNote: "",
        supply: String(pub.supplyTotal ?? 0),
        hope: primary?.known ? primary.text : dash,
        hopeNote: primary?.name || "",
        dots: primary?.dots ?? [],
      },
      delve: presented,
      supplyTotal: pub.supplyTotal ?? 0,
      hopes,
      hasCharacter: hopes.length > 0,
      canOffer: !game.user.isGM && request?.status === "open",
      requestOpen: request?.status === "open",
      requested: request?.requested ?? 0,
      groupSpent,
      groupShortfall: request ? Math.max(0, (Number(request.requested) || 0) - groupSpent) : 0,
    };
  }

  /** @this {PlayerView} */
  static async onOffer() {
    const { offerSupply } = await import("../offer.mjs");
    const owned = explorersForUser();
    const request = getPublic().supplyRequest;
    if (!owned.length) {
      console.warn("great-dark-delve-tools | Offer supply ignored; this user owns no explorer");
      return;
    }
    if (!request || request.status !== "open") {
      console.warn("great-dark-delve-tools | Offer supply ignored; no open request");
      return;
    }
    const groupSpent = (request.claims ?? []).reduce((sum, claim) => sum + (Number(claim.spent) || 0), 0);
    for (const actor of owned) {
      await offerSupply(actor, {
        id: request.id,
        requested: request.requested,
        groupSpent,
        holders: request.holders || owned.length,
      });
    }
  }
}

/**
 * @param {import("../model.mjs").PublicDelve} delve
 */
function presentDelve(delve) {
  const graphic = (delve.zones ?? []).filter((zone) => Number.isInteger(zone.col) && Number.isInteger(zone.row));
  const here = (delve.zones ?? []).find((zone) => zone.current);
  const position = here?.coord || game.i18n.localize("GDDT.GM.Dash");
  const positionNote = here?.identified && here.label ? here.label : "";
  const steps = (delve.path ?? []).map((step) => (
    step.label ? game.i18n.format("GDDT.Chat.PlaceNamed", step) : step.coord
  ));
  if (!graphic.length) {
    return {
      position,
      positionNote,
      map: null,
      legacy: (delve.zones ?? []).map((zone) => ({
        stepLabel: game.i18n.format("GDDT.Player.Step", { step: zone.step }),
        current: Boolean(zone.current),
        explored: Boolean(zone.explored),
        title: zone.identified && zone.label
          ? zone.label
          : zone.current
            ? game.i18n.localize("GDDT.Player.Here")
            : game.i18n.localize("GDDT.Player.Unknown"),
        blightLine: game.i18n.format("GDDT.Player.BlightLine", {
          blight: !zone.blightKnown
            ? game.i18n.localize("GDDT.Player.BlightHidden")
            : zone.blight == null
              ? game.i18n.localize("GDDT.Player.BlightUnset")
              : String(zone.blight),
        }),
      })),
      pathText: steps.join(game.i18n.localize("GDDT.Player.PathJoin")),
      hasPath: steps.length > 0,
    };
  }
  const zones = graphic.map((zone) => ({
    id: zone.coord,
    col: zone.col,
    row: zone.row,
    label: zone.identified ? (zone.label || "") : "",
    blight: zone.blightKnown ? zone.blight : null,
    blightKnown: Boolean(zone.blightKnown),
    explored: Boolean(zone.explored),
    identified: Boolean(zone.identified),
    revealed: Boolean(zone.identified) && !zone.explored,
    connections: Array.isArray(zone.connections) ? zone.connections : [],
    current: Boolean(zone.current),
  }));
  const grid = layoutGrid(zones, {
    pad: 0,
    currentIndex: zones.findIndex((zone) => zone.current),
    markReachable: false,
  });
  return {
    position,
    positionNote,
    legacy: null,
    pathText: steps.join(game.i18n.localize("GDDT.Player.PathJoin")),
    hasPath: steps.length > 0,
    map: {
      ...grid,
      rows: grid.rows.map((row) => ({
        label: row.label,
        cells: row.cells.map((cell) => ({
          ...cell,
          hasZone: cell.index != null,
          className: zoneCellClass(cell, -1),
          blightText: zoneBlightText(cell),
          aria: playerCellLabel(cell),
        })),
      })),
    },
  };
}

/**
 * @param {{ empty?: boolean, current?: boolean, identified?: boolean, label?: string, coord?: string }} cell
 */
function playerCellLabel(cell) {
  if (cell.empty || (!cell.identified && !cell.current)) return "";
  if (cell.current && !cell.identified) return game.i18n.localize("GDDT.Player.Here");
  return game.i18n.format("GDDT.Player.ZoneAt", {
    coord: cell.coord,
    label: cell.label || game.i18n.localize("GDDT.Player.Unknown"),
  });
}
