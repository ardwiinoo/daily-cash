import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const nativeDialogs = ["alert", "confirm", "prompt"];

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "src/generated/**", "playwright-report/**", "test-results/**"] },
  {
    rules: {
      "no-restricted-globals": ["error", ...nativeDialogs.map((name) => ({ name, message: "Use Sheet and Toast, not native dialogs." }))],
      "no-restricted-properties": [
        "error",
        ...nativeDialogs.map((property) => ({ object: "window", property, message: "Use Sheet and Toast, not native dialogs." })),
      ],
    },
  },
];

export default config;
