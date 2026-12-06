/**
 * Read-only window for players. It renders the published snapshot only,
 * never the GM journal, so unexplored zones and hidden blight are absent
 * even if someone inspects this app's data.
 */

import { getPublic } from "../state.mjs";
import { explorersForUser, readHope } from "../system.mjs";
import { clampWindow } from "../ui.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const VIEW_ID = "gddt-player-view";

export class PlayerView extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: VIEW_ID,
    classes: ["gddt", "gddt-player"],
    position: { width: 420, height: 560 },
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
  }

  /** @override */
  _onRender(context, options) {
    super._onRender?.(context, options);
    clampWindow(this);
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
    const mine = explorersForUser()[0] ?? null;
    const hope = readHope(mine);
    const request = pub.supplyRequest ?? null;
    const claims = request?.claims ?? [];
    const groupSpent = claims.reduce((sum, claim) => sum + (Number(claim.spent) || 0), 0);
    return {
      delve: delve ? {
        name: delve.name || game.i18n.localize("GDDT.GM.Unnamed"),
        classLine: delve.delveClass
          ? game.i18n.format("GDDT.Player.Class", { delveClass: delve.delveClass })
          : "",
        zones: (delve.zones ?? []).map((zone) => ({
          step: zone.step,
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
      } : null,
      supplyTotal: pub.supplyTotal ?? 0,
      hopeLine: !mine
        ? ""
        : game.i18n.format("GDDT.GM.HopeLine", {
          name: mine.name,
          text: hope
            ? game.i18n.format("GDDT.GM.HopeValue", hope)
            : game.i18n.localize("GDDT.Player.HopeUnknown"),
        }),
      hopeEmpty: Boolean(mine) && (!hope || hope.value <= 0),
      hasCharacter: Boolean(mine),
      canOffer: !game.user.isGM && request?.status === "open",
      requestOpen: request?.status === "open",
      requested: request?.requested ?? 0,
      groupSpent,
      groupShortfall: request ? Math.max(0, (Number(request.requested) || 0) - groupSpent) : 0,
    };
  }

  /** @this {PlayerView} */
  static async onOffer() {
    const { SupplyPrompt } = await import("./supply-prompt.mjs");
    const requestId = getPublic().supplyRequest?.id;
    return SupplyPrompt.open(requestId);
  }
}
