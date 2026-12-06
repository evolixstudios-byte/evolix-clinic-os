import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

export default [
  { ignores: ["apps/web/.next*/**", "packages/db/generated/**", "public/**", "server/**", "scripts/**", "test/**", "output/**"] },
  ...next,
  ...typescript
];


