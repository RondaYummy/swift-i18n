// Private members end with "_" in the source. Here they get short names, because bundlers
// of applications cannot rename properties. "_" at the start avoids clashes with subclasses.
import { readFileSync, writeFileSync } from "node:fs";
import { transform } from "esbuild";

const files = ["dist/emitter.js", "dist/i18n.js"];
const sources = files.map((file) => readFileSync(file, "utf8"));

const names = new Set(sources.join("").match(/(?<=\.)[a-z]\w*_\b/gi));
const mangleCache = Object.fromEntries([...names].map((name, i) => [name, `_${i.toString(36)}`]));

for (const [index, file] of files.entries()) {
  const { code } = await transform(sources[index], { mangleProps: /[a-z]_$/i, mangleCache });
  writeFileSync(file, code);
}
