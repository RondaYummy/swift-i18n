import { swiftI18n } from "swift-i18n/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    swiftI18n({
      locales: "locales",
      base: "en",
      languageAliases: { ru: "uk" },
      features: { html: false },
    }),
  ],
});
