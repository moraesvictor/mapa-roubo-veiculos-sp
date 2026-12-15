import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**", "**/storybook-static/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["apps/bff/**/*.ts", "packages/**/*.ts", "scripts/**/*.ts", "spikes/**/*.ts", "*.js"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["spikes/**/*.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ["apps/web/**/*.tsx"],
    ...jsxA11y.flatConfigs.strict,
  },
  {
    files: ["apps/web/src/mapa/MapaDeZonas.tsx"],
    rules: {
      "jsx-a11y/no-noninteractive-element-interactions": "off",
      "jsx-a11y/no-noninteractive-tabindex": ["error", { roles: ["application"], tags: [] }],
    },
  },
);
