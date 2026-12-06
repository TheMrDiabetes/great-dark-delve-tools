/**
 * Small UI helpers. Strings always come from lang/en.json.
 */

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
 * Keep the window inside the browser. Foundry stores a pixel height, which
 * at 1280x800 was taller than the visible page and did not scroll.
 * @param {{ position?: { height?: number }, setPosition?: Function, _fitted?: boolean }} app
 */
export function clampWindow(app) {
  if (app._fitted) return;
  app._fitted = true;
  const cap = Math.max(320, Math.min(700, Math.floor(window.innerHeight * 0.8)));
  const current = Number(app.position?.height) || cap;
  app.setPosition?.({ height: Math.min(current, cap) });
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
