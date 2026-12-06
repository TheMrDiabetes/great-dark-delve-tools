/**
 * Live supply prompt. It re-renders as other claims land so the remaining
 * amount stays current. Closing the request closes this window.
 */

import { getPublic } from "../state.mjs";
import { submitClaim } from "../supply.mjs";
import { explorerSupply, explorersForUser } from "../system.mjs";
import { clampWindow, notify } from "../ui.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const PROMPT_ID = "gddt-supply-prompt";

export class SupplyPrompt extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: PROMPT_ID,
    classes: ["gddt", "gddt-supply"],
    position: { width: 440, height: 520 },
    window: {
      icon: "fa-solid fa-box-open",
      resizable: true,
    },
    actions: {
      claim: SupplyPrompt.onClaim,
      pass: SupplyPrompt.onPass,
      dismiss: SupplyPrompt.onDismiss,
    },
  };

  static PARTS = {
    body: {
      template: "modules/great-dark-delve-tools/templates/supply-prompt.hbs",
      scrollable: [""],
    },
  };

  /** @type {string|null} */
  actorId = null;

  /** @type {string|null} */
  draft = null;

  constructor(options = {}) {
    super(options);
    this.options.window.title = game.i18n.localize("GDDT.Supply.PromptTitle");
  }

  /**
   * @param {string} [requestId]
   * @returns {Promise<SupplyPrompt|null>}
   */
  static async open(requestId) {
    if (game.user.isGM) return null;
    if (requestId) {
      for (let attempt = 0; attempt < 15; attempt += 1) {
        if (getPublic().supplyRequest?.id === requestId) break;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }
    const existing = foundry.applications.instances?.get(PROMPT_ID);
    if (existing) {
      await existing.render({ force: true });
      existing.bringToFront?.();
      return existing;
    }
    return new SupplyPrompt().render({ force: true });
  }

  static refresh() {
    const app = foundry.applications.instances?.get(PROMPT_ID);
    if (!app?.rendered) return;
    const request = getPublic().supplyRequest;
    if (!request || request.status !== "open") {
      app.close();
      return;
    }
    const active = document.activeElement;
    app._refocus = active && app.element.contains(active) ? active.getAttribute("name") : null;
    app.render();
  }

  /**
   * @override
   */
  async _prepareContext() {
    const request = getPublic().supplyRequest;
    const open = request?.status === "open";
    const explorers = explorersForUser();
    if (!this.actorId || !explorers.some((actor) => actor.id === this.actorId)) {
      this.actorId = explorers[0]?.id ?? null;
    }
    const actor = this.actorId ? game.actors.get(this.actorId) : null;
    const available = actor ? explorerSupply(actor) : 0;
    const claims = request?.claims ?? [];
    const mine = claims.find((claim) => claim.actorId === this.actorId);
    const groupSpent = claims.reduce((sum, claim) => sum + (Number(claim.spent) || 0), 0);
    const requested = Number(request?.requested) || 0;
    const already = Number(mine?.spent) || 0;
    const canCover = available + already;
    const needed = Math.max(0, requested - groupSpent + already);
    const suggestion = String(Math.min(canCover, needed));
    return {
      isOpen: Boolean(open),
      body: open
        ? game.i18n.format("GDDT.Supply.PromptBody", { requested })
        : game.i18n.localize("GDDT.Supply.Closed"),
      requested,
      groupSpent,
      groupShortfall: Math.max(0, requested - groupSpent),
      availableLine: actor
        ? game.i18n.format("GDDT.Supply.Available", { available, name: actor.name })
        : "",
      hasActor: Boolean(actor),
      several: explorers.length > 1,
      actors: explorers.map((entry) => ({
        id: entry.id,
        name: entry.name,
        selected: entry.id === this.actorId,
      })),
      draft: this.draft ?? suggestion,
      personal: mine && mine.shortfall > 0
        ? game.i18n.format("GDDT.Supply.YourShort", mine)
        : "",
      hasLines: claims.length > 0,
      lines: claims.map((claim) => game.i18n.format(
        claim.shortfall > 0 ? "GDDT.Supply.ClaimLineShort" : "GDDT.Supply.ClaimLine",
        claim,
      )),
    };
  }

  /**
   * @override
   */
  _onRender(context, options) {
    super._onRender(context, options);
    clampWindow(this);
    const select = this.element.querySelector("[name='actorId']");
    select?.addEventListener("change", () => {
      this.actorId = select.value;
      this.draft = null;
      this.render();
    });
    const input = this.element.querySelector("[name='amount']");
    if (input && this.draft != null) input.value = this.draft;
    input?.addEventListener("input", () => {
      this.draft = input.value;
    });
    if (this._refocus) {
      this.element.querySelector(`[name="${this._refocus}"]`)?.focus();
      this._refocus = null;
    }
  }

  /** @this {SupplyPrompt} */
  static onClaim() {
    return this.offer(false);
  }

  /** @this {SupplyPrompt} */
  static onPass() {
    return this.offer(true);
  }

  /** @this {SupplyPrompt} */
  static onDismiss() {
    return this.close();
  }

  /**
   * @param {boolean} pass
   */
  offer(pass) {
    const request = getPublic().supplyRequest;
    if (!request || request.status !== "open") {
      notify("warn", "GDDT.Supply.Closed");
      return this.close();
    }
    const actor = game.actors.get(this.actorId);
    if (!actor) {
      notify("warn", "GDDT.Player.NoCharacter");
      return Promise.resolve();
    }
    const offered = pass ? 0 : this.element.querySelector("[name='amount']")?.value;
    this.draft = pass ? "0" : String(offered ?? "");
    return submitClaim({
      requestId: request.id,
      actorId: actor.id,
      userId: game.user.id,
      actorName: actor.name,
      offered,
    });
  }
}
