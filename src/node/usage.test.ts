// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as compiler from "vue/compiler-sfc";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compareUsage, findKeys, scanFiles, type CodeUsage } from "./usage.js";

vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  return { ...fs, existsSync: vi.fn(fs.existsSync) };
});

function find(file: string, source: string) {
  const usage: CodeUsage = { keys: [], dynamic: [], strings: new Set() };
  findKeys(file, source, usage, () => compiler);
  return usage;
}
const summary = (usage: CodeUsage) =>
  usage.keys.map(({ kind, key, line }) => `${line} ${kind} ${key}`);

describe("findKeys", () => {
  it("reads calls in TypeScript and ignores comments and other functions", () => {
    const usage = find(
      "a.ts",
      `const { t, plural: many, ordinal } = useI18n();
      // t("comment")
      const text = 't("string")';
      t("a"); i18n.t("b"); i18n?.t?.("c");
      many("d", 5); ordinal("e", 1);
      set("f"); map["t"]("g");
      t(<TranslationKey>"h"); t("i" as any); t("j"!);
      exists("k");`
    );
    expect(summary(usage)).toEqual([
      "4 message a",
      "4 message b",
      "4 message c",
      "5 plural d",
      "5 ordinal e",
      "7 message h",
      "7 message i",
      "7 message j",
      "8 message k",
    ]);
    expect(usage.keys.at(-1)?.optional).toBe(true);
  });

  it("evaluates what is known about the key", () => {
    const usage = find(
      "a.js",
      `const KEY = "menu.title";
      t(KEY);
      t(ok ? "yes" : "no");
      t(name || "default");
      t(\`errors.\${code}\`);
      t("errors." + code + ".text");
      t(\`plain\`);
      t(code);
      t(\`\${a}.\${b}\`);`
    );
    expect(summary(usage)).toEqual([
      "2 message menu.title",
      "3 message yes",
      "3 message no",
      "4 message default",
      "5 message errors.*",
      "6 message errors.*.text",
      "7 message plain",
    ]);
    expect(usage.dynamic).toEqual([
      { file: "a.js", line: 4, code: 't(name || "default");' },
      { file: "a.js", line: 8, code: "t(code);" },
      { file: "a.js", line: 9, code: "t(`${a}.${b}`);" },
    ]);
  });

  it("does not guess what it cannot know", () => {
    const usage = find(
      "a.js",
      `const { plural: many } = createApi();
      const { t: { bind }, [name]: x, ...rest } = useI18n();
      many("a", 1);
      (() => t)()("b");
      t(ready && "c");
      t(\`x.\${ok ? "d" : "e"}\`);
      t(1 - 2);
      t(getKey());`
    );
    expect(summary(usage)).toEqual(["5 message c", "6 message x.*"]);
    expect(usage.dynamic.map(({ line }) => line)).toEqual([7, 8]);
  });

  it("reads JSX", () => {
    const usage = find(
      "a.tsx",
      `const App = () => <>
        <p title={t("a")}>{t("b")}</p>
        <Trans keypath="c" />
        <Trans keypath={"d"} count={5} />
        <Trans keypath="e" count={1} ordinal />
        <Other keypath="f" />
      </>;`
    );
    expect(summary(usage)).toEqual([
      "2 message a",
      "2 message b",
      "3 message c",
      "4 plural d",
      "5 ordinal e",
    ]);
  });

  it("ignores Trans without a usable keypath", () => {
    const usage = find("a.jsx", `<><Trans /><Trans {...props} /><Trans keypath /></>;`);
    expect(summary(usage)).toEqual([]);
    expect(usage.dynamic).toHaveLength(1);
  });

  it("reads Vue components without a template or a language", () => {
    expect(summary(find("a.vue", `<script>\nt("a");\n</script>`))).toEqual(["2 message a"]);
    const template = `<template>
  <Trans />
  <Trans keypath />
  <p :title="">{{ }}</p>
  <p>{{ t("b") }}</p>
</template>`;
    expect(summary(find("b.vue", template))).toEqual(["5 message b"]);
  });

  it("reads Vue components with the lines of the file", () => {
    const usage = find(
      "a.vue",
      `<script setup lang="ts">
const { t: translate } = useI18n();
const title: string = translate("a");
</script>

<template>
  <!-- {{ t("comment") }} -->
  <h1 :title="$t('b')">{{ translate("c") }}</h1>
  <li v-for="item in [t('d')]" :key="item" @click="count++; save(t('e'))">
    {{ ok ? $plural("f", 5) : $ordinal("g", 1) }}
  </li>
  <Trans keypath="h"><template #link="{ content }"><component :is="content" /></template></Trans>
  <Trans
    :keypath="'i'"
    :count="5"
  />
</template>`
    );
    expect(summary(usage)).toEqual([
      "3 message a",
      "8 message b",
      "8 message c",
      "9 message d",
      "9 message e",
      "10 plural f",
      "10 ordinal g",
      "12 message h",
      "14 plural i",
    ]);
    expect(usage.dynamic).toEqual([]);
  });

  it("reads unusual but valid code", () => {
    const usage = find(
      "a.js",
      `const { "t": translate } = useI18n(); const [, x] = y; translate("a");`
    );
    expect(summary(usage)).toEqual(["1 message a"]);
  });

  it("skips expressions of a template that it cannot read", () => {
    const text = (content: string) => ({
      type: 5,
      content: { content },
      loc: { start: { line: 1 } },
    });
    const ast = { children: [text("not valid"), text("t('a')")] };
    const descriptor = { script: null, scriptSetup: null, template: { ast } };
    const usage: CodeUsage = { keys: [], dynamic: [], strings: new Set() };
    findKeys("a.vue", "", usage, () => ({ parse: () => ({ descriptor, errors: [] }) }));
    expect(summary(usage)).toEqual(["1 message a"]);
  });

  it("reports broken files", () => {
    expect(() => find("a.vue", "<template><p></template>")).toThrow("a.vue: ");
  });
});

describe("scanFiles", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "swift-i18n-usage-"));
    writeFileSync(join(dir, "a.vue"), "<template>{{ t('a') }}</template>");
    mkdirSync(join(dir, "nested"));
    writeFileSync(join(dir, "nested", "b.ts"), 't("b")');
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  it("uses the Vue version of the project", () => {
    expect(() => scanFiles([dir])).toThrow('"vue" must be installed');

    const vue = join(dir, "node_modules/vue");
    mkdirSync(vue, { recursive: true });
    const compilerPath = createRequire(import.meta.url).resolve("vue/compiler-sfc");
    writeFileSync(
      join(vue, "compiler-sfc.js"),
      `module.exports = require(${JSON.stringify(compilerPath)});`
    );
    expect(summary(scanFiles([dir]))).toEqual(["1 message a", "1 message b"]);
  });

  it("does not parse unchanged files again", () => {
    writeFileSync(join(dir, "a.vue"), "<template>{{ title }}</template>");
    const cache = join(dir, "node_modules/.cache/swift-i18n/usage.json");
    const scan = () => summary(scanFiles([dir], true));
    mkdirSync(join(dir, "node_modules"));
    expect(scan()).toEqual(["1 message b"]);

    // Proves that the second run uses the cache
    const content = readFileSync(cache, "utf8");
    writeFileSync(cache, content.replace('"key":"b"', '"key":"cached"'));
    expect(scan()).toEqual(["1 message cached"]);
    expect(summary(scanFiles([dir]))).toEqual(["1 message b"]);

    writeFileSync(join(dir, "nested/b.ts"), 't("changed")');
    expect(scan()).toEqual(["1 message changed"]);
    rmSync(join(dir, "nested/b.ts"));
    expect(scan()).toEqual([]);
  });

  it("ignores a cache that is damaged, old or cannot be written", () => {
    writeFileSync(join(dir, "a.vue"), "<template />");
    const cache = join(dir, "node_modules/.cache/swift-i18n/usage.json");
    mkdirSync(dirname(cache), { recursive: true });
    for (const content of ["{ broken", JSON.stringify({ version: "0.0.1", files: null })]) {
      writeFileSync(cache, content);
      expect(summary(scanFiles([dir], true))).toEqual(["1 message b"]);
    }
    rmSync(cache);
    mkdirSync(cache); // a folder in place of the file
    expect(summary(scanFiles([dir], true))).toEqual(["1 message b"]);
  });

  it("finds keys in strings of files without calls", () => {
    writeFileSync(join(dir, "a.vue"), "<template />");
    writeFileSync(join(dir, "menu.js"), "export const menu = ['menu.home', \"menu.about\"];");
    const { strings, dynamic } = scanFiles([dir]);
    expect(strings).toContain("menu.home");
    expect(strings).toContain("menu.about");
    expect(dynamic).toEqual([]);
  });

  it("works without a cache when no folder has node_modules", () => {
    // The drive root has no `node_modules` above it, unlike a temporary folder may have
    vi.mocked(existsSync).mockReturnValue(false);
    expect(summary(scanFiles([join(dir, "nested", "b.ts")], true))).toEqual(["1 message b"]);
    vi.mocked(existsSync).mockReset();
  });

  it("accepts single files", () => {
    expect(summary(scanFiles([join(dir, "nested", "b.ts")]))).toEqual(["1 message b"]);
  });
});

describe("compareUsage", () => {
  const messages = {
    items_one: "item",
    items_other: "items",
    place_ordinal_one: "st",
    place_ordinal_other: "th",
    added: "added @:who.name",
    "added@female": "added",
    who: { name: "@:who.full @:who.nobody", full: "Al", other: "x" },
    errors: { e404: "404", e500: "500" },
    menu: { home: "Home" },
    unused: "@:alsoUnused",
    alsoUnused: "x",
  };
  const compare = (source: string, keep?: string[]) => {
    const { missing, unused } = compareUsage(find("a.js", source), messages, keep);
    return { missing: missing.map(({ key }) => key), unused };
  };

  it("connects keys with their forms, variants and links", () => {
    const code = `plural("items", 1); ordinal("place", 1); t("added"); t("errors." + code);
      const menu = ["menu.home"];`;
    expect(compare(code)).toEqual({ missing: [], unused: ["who.other", "unused", "alsoUnused"] });
    expect(compare(code, ["who.*", "*nused"]).unused).toEqual([]);
  });

  it("treats all messages for errors as used by tError", () => {
    const all = compare("const { tError: show } = x; i18n.tError(error)").unused;
    expect(all.filter((key) => key.startsWith("errors."))).toEqual([]);
    const { missing } = compareUsage(find("a.js", "tError(error)"), { hi: "Hi" });
    expect(missing).toEqual([]);
  });

  it("reports keys that would not be found", () => {
    const code = `t("items"); plural("place", 1); ordinal("items", 1); t("err." + code);
      t("who"); exists("nope"); t("items_one");`;
    expect(compare(code).missing).toEqual(["items", "place", "items", "err.*", "who"]);
  });
});
