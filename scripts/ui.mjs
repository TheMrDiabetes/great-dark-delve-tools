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
  const notifications = ui.notifications;
  const fn = notifications?.[level];
  if (typeof fn === "function") fn.call(notifications, message);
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
