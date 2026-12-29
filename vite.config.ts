import { defineConfig, Plugin } from "vite";
import "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { BASE, loadConfig } from "./server/config.js";
import { attachRooms } from "./server/rooms.js";

/** Runs the rooms inside the dev server, so `npm run dev` needs nothing beside it. */
const rooms = (): Plugin => ({
  name: "rooms",
  apply: "serve",
  configureServer(server) {
    if (!server.httpServer || process.env.VITEST) return;
    attachRooms(server.httpServer, loadConfig());
  },
});

export default defineConfig({
  // Constant in dev and prod, so import.meta.env.BASE_URL is identical in both. The
  // GitHub Pages build alone overrides it: npm run build:pages.
  base: BASE,
  plugins: [react(), tsconfigPaths(), rooms()],
  build: {
    // The gh-pages script and the deploy workflow both publish ./build.
    outDir: "build",
  },
  test: {
    environment: "jsdom",
    setupFiles: "src/setupTests.ts",
    globals: true,
  },
});
