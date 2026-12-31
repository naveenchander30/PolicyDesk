import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "node_modules/**",
      ".expo/**",
      "coverage/**",
      "dist/**",
      "android/**",
      "ios/**",
      "babel.config.js",
      "jest.config.js"
    ]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Expo and Node.js run these as they are.
    files: ["app.config.js", "plugins/*.js", "scripts/*.js"],
    languageOptions: { sourceType: "commonjs", globals: { require: "readonly", module: "writable", process: "readonly", console: "readonly", __dirname: "readonly" } },
    rules: { "@typescript-eslint/no-require-imports": "off" }
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          "argsIgnorePattern": "^_",
          "varsIgnorePattern": "^_"
        }
      ]
    }
  }
);
