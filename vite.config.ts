import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// One self-contained dist/index.html: copy it to any booth laptop or tablet
// and it runs offline with no install and no server.
export default defineConfig({
  base: "./",
  plugins: [viteSingleFile()],
});
