/** Package id. Must match module.json and the installed folder name. */
export const MODULE_ID = "great-dark-delve-tools";

/** Official system this module reads from. No files are imported from it. */
export const SYSTEM_ID = "coriolis-tgd";

/** Foundry socket event reserved by `"socket": true` in the manifest. */
export const SOCKET = `module.${MODULE_ID}`;

export const SETTING_PUBLIC = "public";

export const JOURNAL_ROLE = "state";

/** Automation type string published on armor items by coriolis-tgd. */
export const BLIGHT_AUTOMATION = "rollArmorBlight";
