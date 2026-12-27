// @vitest-environment node
import * as compiler from "vue/compiler-sfc";
import { describe, expect, it } from "vitest";
import { compareUsage, findKeys, type CodeUsage } from "./usage.js";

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

  it("reports broken files", () => {
    expect(() => find("a.vue", "<template><p></template>")).toThrow("a.vue: ");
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
    who: { name: "@:who.full", full: "Al", other: "x" },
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

  it("reports keys that would not be found", () => {
    const code = `t("items"); plural("place", 1); ordinal("items", 1); t("err." + code);
      t("who"); exists("nope"); t("items_one");`;
    expect(compare(code).missing).toEqual(["items", "place", "items", "err.*", "who"]);
  });
});
