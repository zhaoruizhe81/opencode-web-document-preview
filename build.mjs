import { build } from "esbuild";
import { mkdirSync, cpSync } from "node:fs";
mkdirSync("dist", { recursive: true });
for (const f of ["hook.js", "view.html", "view.js"]) cpSync(f, "dist/" + f);
for (const key of ["docx", "pptx", "xlsx"]) {
  const name = key + "_parser_bg.wasm";
  cpSync("node_modules/@silurus/ooxml/dist/" + name, "dist/" + name);
  await build({
    entryPoints: ["@silurus/ooxml/" + key],
    bundle: true,
    format: "esm",
    minify: true,
    outfile: "dist/" + key + ".js",
  });
}
for (const f of [
  "build/pdf.min.mjs",
  "build/pdf.worker.min.mjs",
  "cmaps",
  "wasm",
  "standard_fonts",
])
  cpSync("node_modules/pdfjs-dist/" + f, "dist/" + f.split("/").pop(), {
    recursive: true,
  });
for (const f of [
  "@silurus/ooxml/LICENSE",
  "@silurus/ooxml/THIRD_PARTY_NOTICES.md",
  "pdfjs-dist/LICENSE",
])
  cpSync("node_modules/" + f, "dist/notices/" + f, { recursive: true });
