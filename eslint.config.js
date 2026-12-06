/** Flat config for the module sources. Foundry globals are provided at runtime. */

const foundryGlobals = {
  game: "readonly",
  ui: "readonly",
  Hooks: "readonly",
  ChatMessage: "readonly",
  CONST: "readonly",
  JournalEntry: "readonly",
  foundry: "readonly",
  globalThis: "readonly",
  console: "readonly",
  document: "readonly",
  window: "readonly",
  Element: "readonly",
  setTimeout: "readonly",
  clearTimeout: "readonly",
  MutationObserver: "readonly",
  HTMLElement: "readonly",
};

export default [
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: foundryGlobals,
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["tests/**/*.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        console: "readonly",
      },
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
];
