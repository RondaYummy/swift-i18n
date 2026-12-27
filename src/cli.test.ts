// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compareLocales, generateTypes, run } from "./cli.js";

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

  it("explains errors", () => {
    write("en.json", "{");
    expect(run(["check", dir])).toBe(2);
    expect(output.pop()).toContain("en.json");
    write("en.json", ["not", "messages"]);
    expect(run(["check", dir])).toBe(2);
    expect(output.pop()).toContain("expected an object");
    expect(run(["check", dir, "--base", "de"])).toBe(2);
    expect(run(["types", join(dir, "nope.json")])).toBe(2);
    expect(run([])).toBe(2);
    expect(run(["--wrong"])).toBe(2);
    expect(run(["--help"])).toBe(0);
  });
});
