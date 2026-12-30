// Builds the examples and a small application with the library from "dist" and serves them.
import vue from "@vitejs/plugin-vue";
import { fileURLToPath } from "node:url";
import { build, preview } from "vite";
import { swiftI18n } from "../dist/vite.js";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

const apps = [
  { name: "vue", root: "../examples/vue", locales: "src/locales", port: 4301, plugins: [vue()] },
  { name: "react", root: "../examples/react", locales: "src/locales", port: 4302 },
  { name: "app", root: "app", locales: "locales", port: 4303 },
];

for (const { name, root, locales, port, plugins = [] } of apps) {
  const config = {
    root: path(root),
    configFile: false,
    logLevel: "warn",
    plugins: [...plugins, swiftI18n({ locales, preload: true, types: false })],
    resolve: {
      alias: [
        { find: /^swift-i18n$/, replacement: path("../dist/index.js") },
        { find: /^swift-i18n\/(.+)$/, replacement: path("../dist/plugins/$1.js") },
      ],
    },
    esbuild: { jsx: "automatic" },
    build: { outDir: path(`.dist/${name}`), emptyOutDir: true, target: "es2022" },
  };
  await build(config);
  await preview({ ...config, preview: { port, strictPort: true } });
}
