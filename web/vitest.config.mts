import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // the "@/" imports of tsconfig.json
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
