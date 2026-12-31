import { defineConfig } from "vite";
// The build goes beside the models and textures in ../games/storm-watch/assets, which tools/assets.mjs makes. The arcade serves that folder.
export default defineConfig({ base: "./", publicDir: false, build: { outDir: "../games/storm-watch", emptyOutDir: false, target: "es2022", assetsDir: ".", chunkSizeWarningLimit: 1500, rollupOptions: { output: { entryFileNames: "game.js", chunkFileNames: "game-[name].js", assetFileNames: "game[extname]" } } } });
