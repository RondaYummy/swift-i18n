import { defineConfig } from "#q-app";

export default defineConfig(() => ({
  boot: ["i18n"],
  extras: ["material-icons"],
  build: {
    vueRouterMode: "history",
    vitePlugins: [["swift-i18n/vite", { locales: "src/locales" }]],
  },
  devServer: { open: false },
  framework: { lang: "en-US" },
  ssr: { prodPort: 3000, middlewares: ["render"] },
}));
