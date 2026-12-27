// Puts the parser into the command, so that the package needs no dependencies.
// Applications never load this file.
import { readFileSync } from "node:fs";
import { build } from "esbuild";

const license = readFileSync("node_modules/@babel/parser/LICENSE", "utf8").trim();

await build({
  entryPoints: ["dist/node/usage.js"],
  outfile: "dist/node/usage.js",
  allowOverwrite: true,
  bundle: true,
  minify: true,
  format: "esm",
  platform: "node",
  target: "node18",
  external: ["./locales.js"],
  banner: { js: `/*! Contains @babel/parser\n\n${license}\n*/` },
});
