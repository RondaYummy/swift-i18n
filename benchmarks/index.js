// Compares speed and bundle size. Every library translates the same messages.
process.env.NODE_ENV = "production";

const { build } = await import("esbuild");
const { gzipSync } = await import("node:zlib");
const { default: i18next } = await import("i18next");
const { SwiftI18n } = await import("swift-i18n");
const { createI18n } = await import("vue-i18n");

const messages = {
  nested: { text: "Hello" },
  greeting: "Hi {name}, {value}",
  items_one: "{count} item",
  items_other: "{count} items",
};

const swift = new SwiftI18n({ defaultLang: "en", lang: "en", loader: async () => messages });
await swift.init();
await i18next.init({
  lng: "en",
  interpolation: { escapeValue: false },
  resources: {
    en: {
      translation: JSON.parse(
        JSON.stringify(messages).replace(/\{(name|value|count)\}/g, "{{$1}}")
      ),
    },
  },
});
const vue = createI18n({
  legacy: false,
  locale: "en",
  messages: { en: { ...messages, items: "{count} item | {count} items" } },
}).global;

const vars = { name: "Al", value: 3 };
const cases = {
  "plain text": {
    expected: "Hello",
    "swift-i18n": () => swift.t("nested.text"),
    i18next: () => i18next.t("nested.text"),
    "vue-i18n": () => vue.t("nested.text"),
  },
  variables: {
    expected: "Hi Al, 3",
    "swift-i18n": () => swift.t("greeting", vars),
    i18next: () => i18next.t("greeting", vars),
    "vue-i18n": () => vue.t("greeting", vars),
  },
  plural: {
    expected: "5 items",
    "swift-i18n": () => swift.plural("items", 5),
    i18next: () => i18next.t("items", { count: 5 }),
    "vue-i18n": () => vue.t("items", 5),
  },
};

function measure(run) {
  let calls = 0;
  const start = performance.now();
  while (performance.now() - start < 300) {
    for (let i = 0; i < 200; i++) run();
    calls += 200;
  }
  return calls / (performance.now() - start);
}

const speed = {};
for (const [name, { expected, ...libraries }] of Object.entries(cases)) {
  const samples = {};
  for (const [library, run] of Object.entries(libraries)) {
    if (run() !== expected) throw new Error(`${library}, ${name}: "${run()}"`);
    samples[library] = [];
  }
  // Libraries take turns; the first round is a warm-up
  for (let round = 0; round < 8; round++) {
    for (const [library, run] of Object.entries(libraries)) {
      const result = measure(run);
      if (round) samples[library].push(result);
    }
  }
  speed[name] = Object.fromEntries(
    Object.entries(samples).map(([library, values]) => [
      library,
      Math.round(values.sort((a, b) => a - b)[3]),
    ])
  );
}
console.log("Calls per millisecond, median of 7 rounds");
console.table(speed);

const bundles = {
  "swift-i18n + Vue": "export { createSwiftI18n, useI18n } from 'swift-i18n/vue-plugin'",
  "swift-i18n + React": "export { createSwiftI18n, useI18n } from 'swift-i18n/react-plugin'",
  "vue-i18n": "export { createI18n, useI18n } from 'vue-i18n'",
  "i18next + react-i18next":
    "export { default } from 'i18next'; export { useTranslation, initReactI18next } from 'react-i18next'",
};
const sizes = {};
for (const [name, contents] of Object.entries(bundles)) {
  const result = await build({
    stdin: { contents, resolveDir: "." },
    bundle: true,
    minify: true,
    format: "esm",
    write: false,
    logLevel: "error",
    external: ["vue", "react", "react/jsx-runtime"],
    define: {
      "process.env.NODE_ENV": '"production"',
      __VUE_I18N_FULL_INSTALL__: "false",
      __VUE_I18N_LEGACY_API__: "false",
      __INTLIFY_PROD_DEVTOOLS__: "false",
      __INTLIFY_DROP_MESSAGE_COMPILER__: "false",
    },
  });
  sizes[name] = { "KB gzip": +(gzipSync(result.outputFiles[0].contents).length / 1024).toFixed(1) };
}
console.log("Bundle size without the framework");
console.table(sizes);
