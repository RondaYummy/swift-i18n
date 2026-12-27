// Bundles each entry point the way an application does and fails if it outgrows the limit.
import { build } from "esbuild";
import { gzipSync } from "node:zlib";

const limits = {
  "swift-i18n (core)": ["export { SwiftI18n } from './dist/index.js'", 5.2],
  "swift-i18n/vue-plugin": [
    "export { createSwiftI18n, useI18n } from './dist/plugins/vue-plugin.js'",
    5.5,
  ],
  "swift-i18n/react-plugin": [
    "export { createSwiftI18n, useI18n } from './dist/plugins/react-plugin.js'",
    5.5,
  ],
  "swift-i18n/vue-plugin with everything": ["export * from './dist/plugins/vue-plugin.js'", 6.7],
};

for (const [name, [contents, limit]] of Object.entries(limits)) {
  const result = await build({
    stdin: { contents, resolveDir: "." },
    bundle: true,
    minify: true,
    format: "esm",
    write: false,
    logLevel: "error",
    external: ["vue", "react", "react/jsx-runtime"],
  });
  const size = gzipSync(result.outputFiles[0].contents).length / 1024;
  const ok = size <= limit;
  console.log(`${ok ? "✓" : "✗"} ${name}: ${size.toFixed(2)} KB gzip (limit ${limit} KB)`);
  if (!ok) process.exitCode = 1;
}
