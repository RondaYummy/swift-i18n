// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { run } from "./cli.js";
import { compareLocales, findMissingMessages, generateTypes } from "./node/locales.js";

const base = {
  hi: "Hello, {name}",
  nested: { old: "Old", same: "Same" },
  items_one: "One item",
  items_other: "{count} items",
};

describe("compareLocales", () => {
  it("accepts a complete translation with its own plural forms", () => {
    const uk = {
      hi: "Привіт, {name}",
      nested: { old: "Старе", same: "Те саме" },
      items_one: "{count} річ",
      items_few: "{count} речі",
      items_many: "{count} речей",
      items_other: "{count} речі",
    };
    expect(compareLocales("uk", uk, base)).toEqual([]);
    expect(compareLocales("en", base, base)).toEqual([]);
  });

  it("reports every kind of problem", () => {
    const uk = {
      hi: "Привіт, {nme}",
      nested: { same: "", extra: "x" },
      items_one: "{count} річ",
      items_other: "{count} речі",
    };
    expect(compareLocales("uk", uk, base).sort()).toEqual([
      "empty: nested.same",
      "missing plural form: items_few",
      "missing plural form: items_many",
      "missing variable {name}: hi",
      "missing: nested.old",
      "unknown variable {nme}: hi",
      "unused: nested.extra",
    ]);
  });
});

describe("ordinals and variants", () => {
  const messages = {
    place_ordinal_one: "{count}st",
    place_ordinal_two: "{count}nd",
    place_ordinal_few: "{count}rd",
    place_ordinal_other: "{count}th",
    added: "{name} added",
    photos_one: "{count} photo",
    photos_other: "{count} photos",
  };

  it("checks ordinal forms by the rules of the language", () => {
    expect(compareLocales("en", messages, messages)).toEqual([]);
    const de = { ...messages, place_ordinal_one: undefined };
    expect(compareLocales("de", { ...messages, added: "{name}" }, messages)).toEqual([]);
    expect(compareLocales("en", JSON.parse(JSON.stringify(de)), messages)).toEqual([
      "missing plural form: place_ordinal_one",
    ]);
  });

  it("accepts one text for every number", () => {
    const { photos_one, photos_other, ...rest } = messages;
    expect(photos_one).not.toBe(photos_other);
    expect(compareLocales("en", { ...rest, photos: "photos: {count}" }, messages)).toEqual([]);
  });

  it("allows variants that the base language does not have", () => {
    const variants = {
      ...messages,
      "added@female": "{name} added her",
      "added@male": "{nme} added his",
      "photos@female_one": "her photo",
      "nope@female": "x",
    };
    expect(compareLocales("en", variants, messages)).toEqual([
      "missing plural form: photos@female_other",
      "unknown variable {nme}: added@male",
      "missing variable {name}: added@male",
      "unused: nope@female",
    ]);
    expect(compareLocales("en", messages, { ...messages, "added@female": "{name}" })).toEqual([]);
  });
});

describe("findMissingMessages", () => {
  const base = {
    hi: "Hi",
    "hi@female": "Hi, madam",
    list: ["first", "second"],
    items_one: "item",
    items_other: "items",
    place_ordinal_one: "st",
    place_ordinal_other: "th",
  };

  it("takes plural messages as a whole", () => {
    const uk = { hi: "Привіт", list: ["перший"], items_one: "річ", items_many: "речей" };
    expect(findMissingMessages("uk", uk, base)).toEqual({
      list: { 1: "second" },
      items_one: "item",
      items_other: "items",
      place_ordinal_one: "st",
      place_ordinal_other: "th",
    });
  });

  it("finds nothing in a complete language", () => {
    const de = { hi: "Hallo", list: ["1", "2"], items: "Artikel", place_ordinal_other: "{count}." };
    expect(findMissingMessages("de", de, base)).toEqual({});
  });
});

describe("run", () => {
  let dir: string;
  let output: string[];
  const write = (file: string, value: unknown) =>
    writeFileSync(join(dir, file), typeof value === "string" ? value : JSON.stringify(value));

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "swift-i18n-"));
    output = [];
    for (const method of ["log", "error"] as const) {
      vi.spyOn(console, method).mockImplementation(
        (...args: unknown[]) => void output.push(String(args[0]))
      );
    }
  });
  afterEach(() => {
    rmSync(dir, { recursive: true });
    vi.restoreAllMocks();
  });

  it("checks files together with namespace folders", () => {
    write("en.json", { hi: "Hi" });
    write("uk.json", "\uFEFF" + JSON.stringify({ hi: "Привіт" }));
    mkdirSync(join(dir, "en"));
    write("en/shop.json", { title: "Shop" });
    expect(run(["check", dir])).toBe(1);
    expect(output.join("\n")).toContain("missing: shop.title");

    mkdirSync(join(dir, "uk"));
    write("uk/shop.json", { title: "Магазин" });
    expect(run(["check", dir])).toBe(0);
  });

  it("writes types", () => {
    write("en.json", { "my-key": "Hi {name}", list: ["a"] });
    const out = join(dir, "i18n.d.ts");
    expect(run(["types", join(dir, "en.json"), "-o", out])).toBe(0);
    expect(readFileSync(out, "utf8")).toBe(generateTypes({ "my-key": "Hi {name}", list: ["a"] }));
    expect(readFileSync(out, "utf8")).toContain('"my-key": "Hi {name}";');
  });

  it("prints types without --out", () => {
    write("en.json", { hi: "Hi" });
    expect(run(["types", join(dir, "en.json")])).toBe(0);
    expect(output).toEqual([generateTypes({ hi: "Hi" })]);
  });

  it("finds missing and unused keys in the code", () => {
    write("en.json", { title: "Hi", old: "Old", errors: { e404: "Not found" } });
    mkdirSync(join(dir, "src/node_modules"), { recursive: true });
    write("src/a.ts", 't("title");\nt("titel");\nt(code);');
    write("src/a.test.ts", 't("only in tests")');
    write("src/node_modules/b.js", 't("only in packages")');
    const src = join(dir, "src");

    expect(run(["usage", src, "--locales", dir])).toBe(1);
    const text = output.join("\n");
    expect(text).toMatch(/Not in translations:\n {4}\S*src\/a\.ts:2 {2}titel\n/);
    expect(text).toContain("Not used in code:\n    old\n    errors.e404\n");
    expect(text).toMatch(/a\.ts:3 {2}t\(code\);/);
    expect(text).not.toContain("only in");

    write("src/a.ts", 't("title")');
    expect(run(["usage", src, "--locales", dir])).toBe(0);
    expect(run(["usage", src, "--locales", dir, "--strict"])).toBe(1);
    const keep = ["--keep", "errors.*", "--keep", "old"];
    expect(run(["usage", src, "--locales", dir, "--strict", ...keep])).toBe(0);
    expect(run(["usage", src])).toBe(2);
  });

  it("explains errors", () => {
    write("en.json", "{");
    expect(run(["check", dir])).toBe(2);
    expect(output.pop()).toContain("en.json");
    write("en.json", ["not", "messages"]);
    expect(run(["check", dir])).toBe(2);
    expect(output.pop()).toContain("expected an object");
    write("en.json", { hi: "Hi" });
    write("notes.txt", "not a language");
    expect(run(["check", dir])).toBe(0);
    expect(run(["check", dir, "--base", "de"])).toBe(2);
    expect(output.pop()).toContain('No messages for the base language "de"');
    expect(run(["types", join(dir, "nope.json")])).toBe(2);
    expect(run([])).toBe(2);
    expect(run(["--wrong"])).toBe(2);
    expect(run(["--help"])).toBe(0);
  });
});

describe("ICU messages", () => {
  const en = {
    files: "{n, plural, one {# file} other {# files of {owner}}}",
    sel: "{g, select, male {He} female {She} other {They}}",
    place: "{n, selectordinal, one {#st} other {#th}}",
    nested: "{g, select, other {{n, plural, =0 {None} other {Many}}}}",
    date: "On {day, date, ::yMMMd}",
    quoted: "{n, plural, other {'{literal}' and it''s {n}}}",
  };

  it("takes texts of branches for text, not for variables", () => {
    const uk = {
      files: "{n, plural, one {# файл} few {# файли} other {# файлів {owner}}}",
      sel: "{g, select, male {Він} female {Вона} other {Вони}}",
      place: "{n, selectordinal, other {#-й}}",
      nested: "{g, select, other {{n, plural, =0 {Нічого} other {Багато}}}}",
      date: "{day, date, ::yMMMd}",
      quoted: "{n, plural, other {'{буквально}' {n}}}",
    };
    expect(compareLocales("uk", uk, en)).toEqual([]);
  });

  it("still finds wrong variables, also inside branches", () => {
    const uk = { ...en, files: "{n, plural, one {# файл} other {{ownr}}}" };
    expect(compareLocales("uk", uk, en)).toEqual([
      "unknown variable {ownr}: files",
      "missing variable {owner}: files",
    ]);
  });

  it("reads any braces of a broken or unusual message without failing", () => {
    const messages = {
      // A brace that starts no argument, and a format with braces in its style
      empty: "{n, plural, other {{}}}",
      style: "{n, plural, other {{d, date, {x}}}}",
    };
    expect(compareLocales("en", messages, messages)).toEqual([]);
  });

  it("keeps apostrophes of plain messages", () => {
    const messages = { hi: "l'{name}" };
    expect(compareLocales("fr", messages, messages)).toEqual([]);
    expect(compareLocales("fr", { hi: "l'ami" }, messages)).toEqual([
      "missing variable {name}: hi",
    ]);
  });
});
