import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

import rootPkg from "../package.json" with { type: "json" };

// The hero's version label falls back to the manifest the release stamp
// writes, so it reads correctly even before the GitHub API answers.
const fallbackVersion = `v${rootPkg.version}`;

// Builds straight into docs/ so GitHub Pages serves it. emptyOutDir is off
// because docs/assets holds the product screenshots the page depends on.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  define: {
    __FALLBACK_VERSION__: JSON.stringify(fallbackVersion),
  },
  build: {
    outDir: "../docs",
    emptyOutDir: false,
    assetsDir: "assets",
  },
});
