// @ts-check
import { defineConfig } from "astro/config";

// https://astro.build/config
export default defineConfig({
  site: "https://tokupedia.pages.dev",
  output: "static",
  vite: {
    ssr: {
      // @tokupedia/core ships TypeScript source; let Vite transpile it.
      noExternal: ["@tokupedia/core"],
    },
  },
});
