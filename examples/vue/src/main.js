import { createApp } from "vue";
import { createSwiftI18n } from "swift-i18n/vue-plugin";
import App from "./App.vue";

const i18n = await createSwiftI18n({
  defaultLang: "en",
  fallbackLang: "en",
  supportedLangs: ["en", "uk"],
  loader: async (lang) => (await import(`./locales/${lang}.json`)).default,
});

createApp(App).use(i18n).mount("#app");
