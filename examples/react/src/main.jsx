import { createRoot } from "react-dom/client";
import { createSwiftI18n } from "swift-i18n/react-plugin";
import App from "./App.jsx";

const I18nProvider = await createSwiftI18n({
  defaultLang: "en",
  fallbackLang: "en",
  supportedLangs: ["en", "uk"],
  loader: async (lang) => (await import(`./locales/${lang}.json`)).default,
});

createRoot(document.getElementById("app")).render(
  <I18nProvider>
    <App />
  </I18nProvider>
);
