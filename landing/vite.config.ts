import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Builds straight into docs/ so GitHub Pages serves it. emptyOutDir is off
// because docs/assets holds the product screenshots the page depends on.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../docs",
    emptyOutDir: false,
    assetsDir: "assets",
  },
});
