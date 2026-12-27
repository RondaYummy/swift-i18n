import vue from "@vitejs/plugin-vue";
import { swiftI18n } from "swift-i18n/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue(), swiftI18n({ locales: "src/locales" })],
  build: { target: "es2022" },
});
