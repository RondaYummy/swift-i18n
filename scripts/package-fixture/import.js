import { SwiftI18n } from "swift-i18n";
import "swift-i18n/quasar";
import "swift-i18n/react-plugin";
import { swiftI18n } from "swift-i18n/vite";
import "swift-i18n/vue-plugin";

const i18n = new SwiftI18n({ defaultLang: "en", loader: async () => ({ hi: "Hello" }) });
await i18n.init();
if (i18n.t("hi") !== "Hello") throw new Error("The package does not work in Node.js");
if (swiftI18n({ locales: "locales" }).name !== "swift-i18n") throw new Error("No Vite plugin");
