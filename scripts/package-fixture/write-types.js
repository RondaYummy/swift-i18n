import { swiftI18n } from "swift-i18n/vite";
import { build } from "vite";

await build({
  logLevel: "warn",
  plugins: [swiftI18n({ locales: "locales", types: "swift-i18n.d.ts", strict: true })],
  build: { write: false, rollupOptions: { input: "virtual:swift-i18n" } },
});
