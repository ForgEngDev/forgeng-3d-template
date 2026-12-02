import { defineConfig } from "vite";
import path from "node:path";

const vendor = path.resolve(import.meta.dirname, "src/vendor/forgeng");

export default defineConfig({
  publicDir: false,
  resolve: {
    alias: {
      forgeng: path.join(vendor, "forge.esm.js"),
    },
  },
  build: {
    outDir: "dist-api",
    emptyOutDir: true,
    target: "es2022",
    lib: {
      entry: path.resolve(import.meta.dirname, "src/api/buildingsApi.ts"),
      formats: ["es"],
      fileName: () => "buildings.esm.js",
    },
  },
});
