import { defineConfig } from "vite";
// The build goes beside the models, surfaces and light maps in ../games/crash-yard/assets, which the scripts in tools make. The arcade serves that folder.
export default defineConfig({ base: "./", publicDir: false, build: { outDir: "../games/crash-yard", emptyOutDir: false, target: "es2022", assetsDir: ".", assetsInlineLimit: 0, chunkSizeWarningLimit: 2500, rollupOptions: { output: { entryFileNames: "game.js", chunkFileNames: "game-[name].js", assetFileNames: (a) => (a.names[0]?.endsWith(".wasm") ? "physics.wasm" : "game[extname]") } } } });
