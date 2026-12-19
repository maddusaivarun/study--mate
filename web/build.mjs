import { cpSync, mkdirSync } from "node:fs";
import { build } from "esbuild";
mkdirSync("dist", { recursive: true });
for (const file of [
  "index.html",
  "book.svg",
  "styles.css",
  "node_modules/pdfjs-dist/build/pdf.min.mjs",
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "node_modules/sql.js/dist/sql-wasm.js",
  "node_modules/sql.js/dist/sql-wasm.wasm",
  "node_modules/pdfjs-dist/cmaps",
  "node_modules/pdfjs-dist/standard_fonts",
  "node_modules/pdfjs-dist/wasm",
])
  cpSync(file, "dist/" + file.split("/").pop(), { recursive: true });
await build({
  entryPoints: ["main.js"],
  format: "esm",
  bundle: true,
  minify: true,
  external: ["./pdf.min.mjs"],
  outfile: "dist/main.js",
});
for (const file of [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
])
  cpSync("node_modules/" + file, "dist/" + file.split("/").pop());
