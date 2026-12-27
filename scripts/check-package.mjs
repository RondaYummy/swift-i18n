// Packs the library and uses the archive like a real project does: imports it in
// plain Node.js, runs the CLI and checks the published types.
import { execFileSync, execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = ".package-check"; // inside the repository, so that vue and react are resolved from it
const target = join(dir, "node_modules", "swift-i18n");
rmSync(dir, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

execSync(`npm pack --silent --pack-destination ${dir}`, { stdio: ["ignore", "ignore", "inherit"] });
const { version, bin } = JSON.parse(readFileSync("package.json", "utf8"));
const archive = `swift-i18n-${version}.tgz`;
const files = execFileSync("tar", ["-tf", archive], { cwd: dir, encoding: "utf8" })
  .trim()
  .split(/\r?\n/);
const extra = files.filter((file) => /\.test\.|^package\/(src|docs)\//.test(file));
if (extra.length) throw new Error(`Unexpected files in the package: ${extra.join(", ")}`);
execFileSync("tar", ["-xf", archive, "--strip-components=1", "-C", "node_modules/swift-i18n"], {
  cwd: dir,
});
cpSync("scripts/package-fixture", dir, { recursive: true });
writeFileSync(join(dir, "package.json"), '{ "type": "module" }');

const node = (...args) => execFileSync(process.execPath, args, { cwd: dir, stdio: "inherit" });
const cli = join("node_modules", "swift-i18n", bin["swift-i18n"]);
node("import.js");
node(cli, "check", "locales");
node(cli, "usage", "app.jsx", "--locales", "locales", "--strict");
// The plugin writes the types with the reference to "virtual:swift-i18n"
node("write-types.js");
for (const [module, moduleResolution] of [
  ["esnext", "bundler"],
  ["nodenext", "nodenext"],
]) {
  const compilerOptions = { module, moduleResolution, target: "es2022", jsx: "react-jsx" };
  const config = {
    compilerOptions: { ...compilerOptions, strict: true, noEmit: true, types: [] },
    files: ["swift-i18n.d.ts", "types.tsx", "vite.config.ts"],
  };
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify(config));
  node(join("..", "node_modules", "typescript", "bin", "tsc"), "-p", ".");
}
rmSync(dir, { recursive: true, force: true });
console.log(`✓ package is usable (${files.length} files)`);
