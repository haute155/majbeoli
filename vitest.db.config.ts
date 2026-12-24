import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.db.test.ts"],
    globalSetup: "./src/server/db/test-setup.ts",
    fileParallelism: false,
  },
});
