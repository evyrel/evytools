import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: { port: 1420, strictPort: true },
  cacheDir: "../cache/vite",
  build: { target: "safari15" },
  test: { environment: "jsdom", include: ["tests/*.test.{ts,tsx}"] },
});
