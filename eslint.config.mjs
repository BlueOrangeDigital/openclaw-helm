import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const eslintConfig = [
  { ignores: [".worktrees/", "infra/", "scripts/"] },
  ...coreWebVitals,
  ...typescript,
  {
    files: ["src/tests/**/*.test.ts", "src/tests/**/*.test.tsx"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
];
export default eslintConfig;
