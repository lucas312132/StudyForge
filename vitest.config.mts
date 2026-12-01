import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    env: { TZ: "America/Sao_Paulo", PGLITE_DIR: "memory://", ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "" },
    testTimeout: 30000,
    fileParallelism: false,
  },
});
