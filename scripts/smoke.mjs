// Uses the built package the way an application does, on Node.js versions that the
// test tools do not support. If ".vite5" exists, builds an application with that Vite.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const { SwiftI18n, detectRequestLanguage } = await import("swift-i18n");
await import("swift-i18n/vue-plugin");
await import("swift-i18n/react-plugin");
await import("swift-i18n/quasar");
const { swiftI18n } = await import("swift-i18n/vite");

const messages = { hi: "Hello, {name}", items_one: "{count} item", items_other: "{count} items" };
const i18n = new SwiftI18n({ defaultLang: "en", loader: async () => messages });
await i18n.init();
const result = [i18n.t("hi", { name: "A" }), i18n.plural("items", 2), i18n.dir, i18n.n(1.5)];
if (result.join() !== "Hello, A,2 items,ltr,1.5") throw new Error(`Wrong result: ${result}`);
const request = { supportedLangs: ["en", "zh-TW"], defaultLang: "en", acceptLanguage: "zh-HK" };
if (detectRequestLanguage(request) !== "zh-TW") throw new Error("Wrong language of a request");

const dir = ".smoke";
rmSync(dir, { recursive: true, force: true });
mkdirSync(join(dir, "locales"), { recursive: true });
writeFileSync(join(dir, "locales", "en.json"), JSON.stringify(messages));
writeFileSync(join(dir, "app.js"), 't("hi"); plural("items", 2);');
const cli = (...args) =>
  execFileSync(process.execPath, ["dist/bin.js", ...args], { stdio: "inherit" });
cli("check", join(dir, "locales"));
cli("usage", join(dir, "app.js"), "--locales", join(dir, "locales"), "--strict", "--no-cache");

const vite = join(".vite5", "node_modules", "vite", "dist", "node", "index.js");
if (existsSync(vite)) {
  const { build, version } = await import(pathToFileURL(vite).href);
  writeFileSync(join(dir, "index.html"), '<script type="module" src="/main.js"></script>');
  writeFileSync(
    join(dir, "main.js"),
    'import { options } from "virtual:swift-i18n"; console.log(options);'
  );
  const plugin = swiftI18n({ locales: "locales", types: false, preload: true });
  await build({ root: dir, configFile: false, logLevel: "warn", plugins: [plugin] });
  console.log(`✓ builds with Vite ${version}`);
}
rmSync(dir, { recursive: true, force: true });
console.log(`✓ the package works on Node.js ${process.versions.node}`);
