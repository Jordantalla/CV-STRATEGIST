import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "src-tauri/target", "src-tauri/gen", "node_modules"] },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    // D-003 : la logique métier reste indépendante de l'interface et de Tauri.
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["react", "react-dom", "react/*"], message: "src/core ne doit pas dépendre de React (D-003)." },
            { group: ["@tauri-apps/*"], message: "src/core ne doit pas dépendre de Tauri (D-003)." },
            { group: ["../features/*", "../ui/*", "../lib/*"], message: "src/core ne dépend d'aucune autre couche (D-003)." },
          ],
        },
      ],
    },
  },
);
