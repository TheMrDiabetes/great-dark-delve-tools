/**
 * Small UI helpers. Strings always come from lang/en.json.
 */

import { MODULE_ID } from "./constants.mjs";

/**
 * @param {"info"|"warn"|"error"} level
 * @param {string} key
 * @param {Record<string, string|number>} [data]
 */
export function notify(level, key, data) {
  const message = data ? game.i18n.format(key, data) : game.i18n.localize(key);
  notifyText(level, message);
}

/**
 * @param {"info"|"warn"|"error"} level
 * @param {string} message
 */
export function notifyText(level, message) {
  const notifications = ui.notifications;
  const fn = notifications?.[level];
  if (typeof fn === "function") fn.call(notifications, message);
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Keep a short window, such as the supply prompt, inside the browser.
 * The delve panels remember a size instead, and only shrink when the
 * browser itself is smaller than that size.
 * @param {{ position?: { height?: number }, setPosition?: Function, _fitted?: boolean }} app
 */
export function clampWindow(app) {
  if (app._fitted) return;
  app._fitted = true;
  const cap = Math.max(320, window.innerHeight - 48);
  const current = Number(app.position?.height) || cap;
  if (current > cap) app.setPosition?.({ height: cap });
}

/**
 * A window size saved on this browser, or null when the user has not set one.
 * @param {string} key
 * @returns {{ width: number, height: number, left?: number, top?: number }|null}
 */
export function readPanelPosition(key) {
  let saved;
  try {
    saved = game.settings.get(MODULE_ID, key);
  } catch (error) {
    console.error(error);
    return null;
  }
  if (!saved || typeof saved !== "object") return null;
  const width = Math.round(Number(saved.width));
  const height = Math.round(Number(saved.height));
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 280 || height < 280) return null;
  const position = { width, height };
  const left = Number(saved.left);
  const top = Number(saved.top);
  if (Number.isFinite(left)) position.left = left;
  if (Number.isFinite(top)) position.top = top;
  return position;
}

/**
 * Remember width and height, and where the window was, for the next open.
 * @param {string} key
 * @param {{ width?: number, height?: number, left?: number, top?: number }|null|undefined} position
 */
export function writePanelPosition(key, position) {
  const width = Math.round(Number(position?.width));
  const height = Math.round(Number(position?.height));
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 280 || height < 280) return;
  const previous = readPanelPosition(key);
  const top = Number(position.top);
  // A browser that is narrower than the chosen size squeezes the window.
  // That squeeze is not a new choice, so the larger size stays saved.
  if (previous && width < previous.width && width >= window.innerWidth - 1) return;
  if (previous && height < previous.height && Number.isFinite(top) && height >= window.innerHeight - top - 8) {
    return;
  }
  const stored = { width, height };
  const left = Number(position.left);
  if (Number.isFinite(left)) stored.left = Math.round(left);
  if (Number.isFinite(top)) stored.top = Math.round(top);
  game.settings.set(MODULE_ID, key, stored).catch((error) => console.error(error));
}

/**
 * Use a saved size when there is one. Otherwise use the preferred size.
 * Either way, stay inside the browser so the bottom of the window is reachable.
 * A saved 700 by 600 is not replaced by the preferred default.
 * @param {{ width: number, height: number, left?: number, top?: number }|null} saved
 * @param {{ width: number, height: number }} preferred
 * @param {{ width: number, height: number }} [viewport]
 */
export function placePanel(saved, preferred, viewport) {
  const view = viewport ?? { width: window.innerWidth, height: window.innerHeight };
  const source = saved ?? preferred;
  const top = Number.isFinite(saved?.top) ? Math.max(8, saved.top) : 48;
  const maxW = Math.max(320, view.width);
  const maxH = Math.max(360, view.height - top);
  const position = {
    width: Math.min(source.width, maxW),
    height: Math.min(source.height, maxH),
  };
  if (Number.isFinite(saved?.left)) position.left = Math.max(0, Math.min(saved.left, maxW));
  if (Number.isFinite(saved?.top)) position.top = top;
  return position;
}

/**
 * True while the user is typing in this window. Callers skip re-rendering
 * so a sync does not wipe the field.
 * @param {{ element?: HTMLElement, rendered?: boolean }|null|undefined} app
 * @returns {boolean}
 */
export function editingText(app) {
  const active = document.activeElement;
  if (!active || !app?.element?.contains(active)) return false;
  return active.tagName === "INPUT" || active.tagName === "TEXTAREA";
}

/**
 * Dialog content Foundry will not sanitize away. The text is escaped by
 * textContent, so a delve or character name cannot inject markup.
 * @param {string} text
 * @returns {HTMLDivElement}
 */
export function textBlock(text) {
  const wrap = document.createElement("div");
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  wrap.append(paragraph);
  return wrap;
}

/**
 * Classes for one map square. Empty cells stay blank so a hidden branch
 * is not drawn as a zone.
 * @param {{ empty?: boolean, explored?: boolean, current?: boolean, reachable?: boolean, revealed?: boolean, identified?: boolean, index?: number|null }} cell
 * @param {number} selectedIndex
 * @returns {string}
 */
export function zoneCellClass(cell, selectedIndex) {
  const names = ["gddt-cell"];
  names.push(cell.empty ? "is-empty" : "is-zone");
  if (cell.explored) names.push("is-explored");
  if (cell.current) names.push("is-current");
  if (cell.reachable && !cell.current) names.push("is-reachable");
  if (!cell.empty && !cell.explored && (cell.revealed || cell.identified)) names.push("is-revealed");
  if (cell.index != null && cell.index === selectedIndex) names.push("is-selected");
  return names.join(" ");
}

/**
 * @param {{ empty?: boolean, blightKnown?: boolean, blight?: number|null }} cell
 * @returns {string}
 */
export function zoneBlightText(cell) {
  if (!cell || cell.empty || cell.blightKnown === false || cell.blight == null) return "";
  return String(cell.blight);
}

/**
 * Keep a scroller where the GM left it across a re-render.
 * @param {{ element?: HTMLElement }} app
 * @param {string} selector
 */
export function restoreScroll(app, selector) {
  const node = app.element?.querySelector(selector);
  if (!node) return;
  const key = `_scroll:${selector}`;
  const saved = app[key];
  if (saved) {
    node.scrollTop = saved.top;
    node.scrollLeft = saved.left;
  }
  node.addEventListener("scroll", () => {
    app[key] = { top: node.scrollTop, left: node.scrollLeft };
  }, { passive: true });
}
