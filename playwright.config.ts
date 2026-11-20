import { defineConfig } from "@playwright/test";

// E2E no navegador do sistema (Edge por padrão no Windows; use PW_CHANNEL=chrome ou instale o Chromium do Playwright).
export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: 1,
  use: { baseURL: "http://localhost:3000", channel: process.env.PW_CHANNEL ?? "msedge", locale: "pt-BR", trace: "retain-on-failure" },
  webServer: { command: "npm run dev", url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
});
