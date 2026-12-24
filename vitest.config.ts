import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: [
        "lib/lead-validation.ts",
        "lib/lead-rate-limit.ts",
        "lib/lead-notification.ts",
        "lib/security-headers.ts",
        "lib/i18n.ts",
        "lib/content.ts",
        "lib/blog.ts",
        "lib/site-url.ts",
        "lib/preview-sign-in.ts",
        "lib/rich-text.ts",
        "lib/supabase-key.ts",
        "lib/structured-data.ts",
        "lib/business.ts",
        "lib/llms.ts",
        "lib/seo-metadata.ts",
        "app/llms.txt/route.ts",
        "app/llms-full.txt/route.ts",
        "app/admin/preview/route.ts",
        "app/api/leads/route.ts",
        "app/api/health/route.ts",
        "app/sitemap.ts",
        "app/robots.ts",
      ],
      thresholds: {
        branches: 100,
        functions: 100,
        lines: 100,
        statements: 100,
      },
    },
  },
});
