import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    env: { DATABASE_URL: "file:./test.db", EMAIL_PROVIDER: "console", UPLOAD_DIR: ".test-uploads", LISTING_AUTO_APPROVE: "true", PAYMENTS_PROVIDER: "fake", PLATFORM_FEE_PERCENT: "10" },
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false,
  },
});
