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

// The same messages in the syntax of i18next and vue-i18n
const forI18next = (all) =>
  JSON.parse(JSON.stringify(all).replace(/\{(name|value|count)\}/g, "{{$1}}"));
const forVue = (all) => ({ ...all, items: "{count} item | {count} items" });

async function createSwift(all) {
  const i18n = new SwiftI18n({ defaultLang: "en", lang: "en", loader: async () => all });
  await i18n.init();
  return i18n;
}
async function createNext(translation) {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: "en",
    interpolation: { escapeValue: false },
    resources: { en: { translation } },
  });
  return i18n;
}
const createVue = (all) =>
  createI18n({ legacy: false, locale: "en", messages: { en: all } }).global;

const swift = await createSwift(messages);
const next = await createNext(forI18next(messages));
const vue = createVue(forVue(messages));

// Numbers that do not repeat soon, like prices or counters
let count = 0;
const nextCount = () => 2 + (count++ % 100_000);

const vars = { name: "Al", value: 3 };
const cases = {
  "plain text": {
    expected: "Hello",
    "swift-i18n": () => swift.t("nested.text"),
    i18next: () => next.t("nested.text"),
    "vue-i18n": () => vue.t("nested.text"),
  },
  variables: {
    expected: "Hi Al, 3",
    "swift-i18n": () => swift.t("greeting", vars),
    i18next: () => next.t("greeting", vars),
    "vue-i18n": () => vue.t("greeting", vars),
  },
  "plural, the same number": {
    expected: "5 items",
    "swift-i18n": () => swift.plural("items", 5),
    i18next: () => next.t("items", { count: 5 }),
    "vue-i18n": () => vue.t("items", 5),
  },
  "plural, different numbers": {
    expected: /^\d+ items$/,
    "swift-i18n": () => swift.plural("items", nextCount()),
    i18next: () => next.t("items", { count: nextCount() }),
    "vue-i18n": () => vue.t("items", nextCount()),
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
    const result = run();
    const ok = expected instanceof RegExp ? expected.test(result) : result === expected;
    if (!ok) throw new Error(`${library}, ${name}: "${result}"`);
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

// The first translation of each message, when nothing is remembered yet
const many = Object.fromEntries(
  Array.from({ length: 10_000 }, (_, i) => [`key${i}`, `Message ${i} for {name}`])
);
const keys = Object.keys(many);
const manyForNext = forI18next(many);
const creators = {
  "swift-i18n": async () => {
    const i18n = await createSwift(many);
    return (key) => i18n.t(key, vars);
  },
  i18next: async () => {
    const i18n = await createNext(manyForNext);
    return (key) => i18n.t(key, vars);
  },
  "vue-i18n": async () => {
    const i18n = createVue({ ...many });
    return (key) => i18n.t(key, vars);
  },
};
const first = {};
for (const [library, create] of Object.entries(creators)) {
  const samples = [];
  for (let round = 0; round < 5; round++) {
    const t = await create();
    const start = performance.now();
    for (const key of keys) t(key);
    samples.push(performance.now() - start);
    if (t("key1") !== "Message 1 for Al") throw new Error(`${library}: "${t("key1")}"`);
  }
  first[library] = { ms: +samples.sort((a, b) => a - b)[2].toFixed(1) };
}
console.log("The first translation of 10,000 different messages, median of 5 runs");
console.table(first);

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
