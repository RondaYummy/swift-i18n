import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "./emitter.js";
import { formatDate, formatNumber } from "./formats.js";
import { SwiftI18n } from "./i18n.js";
import { matchLanguage } from "./locale.js";
import { parseRich } from "./rich.js";
import { detectRequestLanguage, serializeState } from "./server.js";
import type { Options } from "./types/index.js";

const messages: Record<string, any> = {
  en: {
    a: "a en",
    b: "b en",
    c: "c en",
    empty: "filled",
    cats_one: "{count} cat",
    cats_other: "{count} cats",
  },
  uk: { a: "a uk", b: "b uk", empty: "", onlyEmpty: "" },
  "uk-UA": { a: "a uk-UA" },
  zh_CN: { cats_other: "{count} 只猫" },
};

const create = (options: Partial<Options> = {}) =>
  new SwiftI18n({
    defaultLang: "en",
    lang: "en",
    loader: async (lang) => messages[lang],
    ...options,
  });

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("fallback chain", () => {
  const read = (i18n: SwiftI18n) => ["a", "b", "c", "d"].map((key) => i18n.t(key));

  it("tries the languages in order", async () => {
    const i18n = create({ lang: "uk-UA", fallbackLang: ["uk", "en"] });
    await i18n.init();
    expect(read(i18n)).toEqual(["a uk-UA", "b uk", "c en", "d"]);
    expect(i18n.plural("cats", 21)).toBe("21 cats");
  });

  it("can differ per language", async () => {
    const loader = vi.fn(async (lang: string) => messages[lang]);
    const i18n = create({ loader, fallbackLang: { "uk-UA": ["uk"], default: "en" } });
    await i18n.init();
    expect(loader.mock.calls).toEqual([["en"]]);
    await i18n.changeLanguage("uk-UA");
    expect(read(i18n)).toEqual(["a uk-UA", "b uk", "c", "d"]);
    await i18n.changeLanguage("uk");
    expect(read(i18n)).toEqual(["a uk", "b uk", "c en", "d"]);
    expect(loader).toHaveBeenCalledTimes(3);
  });
});

describe("returnEmptyString", () => {
  it("treats empty messages as missing by default", async () => {
    const i18n = create({ lang: "uk", fallbackLang: "en" });
    await i18n.init();
    expect(i18n.t("empty")).toBe("filled");
    expect(i18n.t("onlyEmpty")).toBe("onlyEmpty");
  });

  it("returns empty messages when enabled", async () => {
    const i18n = create({ lang: "uk", fallbackLang: "en", returnEmptyString: true });
    await i18n.init();
    expect(i18n.t("empty")).toBe("");
    expect(i18n.t("c")).toBe("c en");
  });
});

describe("language codes with an underscore", () => {
  it("work with plural forms, formats and the lang attribute", async () => {
    const i18n = create({ lang: "zh_CN" });
    await i18n.init();
    expect(i18n.plural("cats", 2)).toBe("2 只猫");
    expect(i18n.currency(5, "CNY")).toBe("¥5.00");
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(formatNumber(1.5, "de_DE")).toBe("1,5");
  });
});

describe("formatting for the current language", () => {
  it("follows the language", async () => {
    const i18n = create();
    await i18n.init();
    const date = new Date(2025, 7, 28);
    expect(i18n.n(1234.5)).toBe("1,234.5");
    expect(i18n.currency(5, "USD")).toBe("$5.00");
    await i18n.changeLanguage("uk");
    expect(i18n.n(0.5, { style: "percent" })).toBe(formatNumber(0.5, "uk", { style: "percent" }));
    expect(i18n.d(date, { dateStyle: "long" })).toBe(formatDate(date, "uk", { dateStyle: "long" }));
    expect(i18n.d(date, { dateStyle: "long" })).toContain("серпня");
  });
});

describe("namespaces", () => {
  const setup = (options: Partial<Options> = {}) => {
    const namespaceLoader = vi.fn(async (lang: string, name: string) => ({
      title: `${name} ${lang}`,
    }));
    return { namespaceLoader, i18n: create({ namespaceLoader, ...options }) };
  };

  it("loads a namespace once and keeps it for other languages", async () => {
    const { i18n, namespaceLoader } = setup();
    await i18n.init();
    expect(i18n.t("shop.title")).toBe("shop.title");
    await Promise.all([i18n.loadNamespace("shop"), i18n.loadNamespace("shop", "blog")]);
    await i18n.loadNamespace("shop");
    expect(i18n.t("shop.title")).toBe("shop en");
    expect(i18n.t("blog.title")).toBe("blog en");
    expect(namespaceLoader).toHaveBeenCalledTimes(2);

    await i18n.changeLanguage("uk");
    expect(i18n.t("shop.title")).toBe("shop uk");
    expect(i18n.t("a")).toBe("a uk");
    expect(messages.en.shop).toBeUndefined(); // the loaded module is not modified
  });

  it("adds a namespace to a language that is already cached", async () => {
    const { i18n } = setup();
    await i18n.init();
    await i18n.changeLanguage("uk");
    await i18n.loadNamespace("shop");
    await i18n.changeLanguage("en");
    expect(i18n.t("shop.title")).toBe("shop en");
  });

  it("survives a language change during loading", async () => {
    const { i18n } = setup();
    await i18n.init();
    await Promise.all([i18n.loadNamespace("shop"), i18n.changeLanguage("uk")]);
    expect(i18n.t("shop.title")).toBe("shop uk");
    await Promise.all([i18n.changeLanguage("en"), i18n.loadNamespace("blog")]);
    expect(i18n.t("blog.title")).toBe("blog en");
  });

  it("loads initial namespaces, also for fallbacks", async () => {
    const { i18n } = setup({ namespaces: ["shop"], lang: "uk", fallbackLang: "en" });
    await i18n.init();
    expect(i18n.t("shop.title")).toBe("shop uk");
    expect(i18n.allBundles.en.shop).toEqual({ title: "shop en" });
  });

  it("does not break language changes after a failed request", async () => {
    const { i18n, namespaceLoader } = setup();
    await i18n.init();
    namespaceLoader.mockRejectedValueOnce(new Error("offline"));
    await expect(i18n.loadNamespace("shop")).rejects.toThrow("offline");
    await i18n.changeLanguage("uk");
    expect(i18n.lang).toBe("uk");
    await i18n.loadNamespace("shop");
    expect(i18n.t("shop.title")).toBe("shop uk");
  });

  it("requires a namespaceLoader", async () => {
    const i18n = create();
    await i18n.init();
    await expect(i18n.loadNamespace("shop")).rejects.toThrow("No namespaceLoader");
  });
});

describe("server state", () => {
  it("continues in the browser without loading anything", async () => {
    const server = create({
      lang: "uk",
      fallbackLang: "en",
      namespaces: ["shop"],
      namespaceLoader: async () => ({ title: "</script><script>alert(1)</script>" }),
    });
    await server.init();
    const script = serializeState(server.getState());
    expect(script).not.toContain("<");

    const loader = vi.fn(async (lang: string) => messages[lang]);
    const client = create({
      lang: "en",
      loader,
      fallbackLang: "en",
      initialState: JSON.parse(script),
    });
    expect(client.lang).toBe("uk"); // before init()
    expect([client.t("a"), client.t("c")]).toEqual(["a uk", "c en"]);
    expect(client.t("shop.title")).toBe("</script><script>alert(1)</script>");
    await client.init();
    expect(loader).not.toHaveBeenCalled();
  });

  it.each([
    [{ cookie: "x=1; swift_i18n_lang=uk", acceptLanguage: "en" }, "uk"],
    [{ cookie: "swift_i18n_lang=zz", acceptLanguage: "fr;q=0.9, uk-UA;q=0.8, en;q=0.1" }, "uk"],
    [{ acceptLanguage: "en;q=0.5,pt" }, "pt-BR"],
    [{ acceptLanguage: "uk;q=0, *" }, "en"],
    [{ acceptLanguage: null, cookie: null }, "en"],
  ])("detects the language of a request: %j", (request, expected) => {
    expect(
      detectRequestLanguage({
        supportedLangs: ["en", "uk", "pt-BR"],
        defaultLang: "en",
        ...request,
      })
    ).toBe(expected);
  });

  it("matches regional languages", () => {
    expect(matchLanguage(["zh-cn"], ["en", "zh_CN"])).toBe("zh_CN");
    expect(matchLanguage(["en-GB"], ["en-US", "en"])).toBe("en");
    expect(matchLanguage(["fr"], ["en"])).toBeUndefined();
  });
});

describe("rich messages", () => {
  it("parses nested, self-closing and unpaired tags", () => {
    expect(parseRich("a <x>b <y/>c</x> d")).toEqual([
      "a ",
      { tag: "x", children: ["b ", { tag: "y", children: [] }, "c"] },
      " d",
    ]);
    expect(parseRich("1 < 2 <x>open").join("")).toBe("1 < 2 <x>open");
    expect(parseRich("end</x>").join("")).toBe("end</x>");
    expect(parseRich("<x>a <y>b</x>")).toEqual([{ tag: "x", children: ["a ", "<y>", "b"] }]);
  });

  it("never creates tags from values", async () => {
    const i18n = create({ loader: async () => ({ m: "<b>{x}</b>" }), escapeParameter: true });
    await i18n.init();
    for (const x of ["</b><a>&", { toString: () => "</b><a>&" }]) {
      expect(i18n.rich("m", { x })).toEqual([{ tag: "b", children: ["</b><a>&"] }]);
    }
  });
});

describe("custom compiler errors", () => {
  it("falls back to the built-in format", async () => {
    const i18n = create({
      loader: async () => ({ hi: "Hello, {name}" }),
      messageCompiler: () => {
        throw new Error("bad syntax");
      },
    });
    await i18n.init();
    expect(i18n.t("hi", { name: "Al" })).toBe("Hello, Al");
    expect(console.warn).toHaveBeenCalledWith(
      '[swift-i18n] Formatter error for key "hi": bad syntax'
    );
  });
});

describe("options", () => {
  it("are readable", () => {
    const i18n = create({ fallbackLang: ["uk", "en"], supportedLangs: ["en", "uk"] });
    expect(i18n.fallbackLang).toEqual(["uk", "en"]);
    expect(i18n.locales).toEqual(["en", "uk"]);
  });

  it("warnOnMissing: false disables warnings", async () => {
    const i18n = create({ warnOnMissing: false });
    await i18n.init();
    expect(i18n.t("nope")).toBe("nope");
    expect(console.warn).not.toHaveBeenCalled();
  });
});

describe("EventEmitter", () => {
  it("supports once, off and changes during emit", () => {
    const emitter = new EventEmitter<{ x: [number] }>();
    const calls: string[] = [];
    const always = (value: number) => calls.push(`always ${value}`);
    emitter.once("x", (value) => calls.push(`once ${value}`)).on("x", always);
    expect(emitter.emit("x", 1)).toBe(true);
    emitter.emit("x", 2);
    emitter.removeListener("x", always); // the same as off()
    expect(emitter.emit("x", 3)).toBe(false);
    expect(calls).toEqual(["once 1", "always 1", "always 2"]);
  });
});
