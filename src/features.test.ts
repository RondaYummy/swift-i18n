import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCalendar } from "./calendar.js";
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

describe("defaults of formats", () => {
  const date = "2026-12-27T22:30:00Z";
  const setup = async (options: Partial<Options> = {}) => {
    const i18n = create({ timeZone: "Europe/Kyiv", currency: "UAH", ...options });
    await i18n.init();
    return i18n;
  };

  it("use the time zone for all dates", async () => {
    const i18n = await setup();
    expect(i18n.d(date, "time")).toBe("12:30 AM");
    expect(i18n.d(date)).toBe("12/28/2026");
    expect(i18n.d(date, { dateStyle: "short", timeZone: "UTC" })).toBe("12/27/26");
    expect(i18n.d("2026-12-27", "long")).toBe("December 27, 2026");
    const now = "2026-12-27T10:00:00Z";
    expect(createCalendar(i18n).relative(date, { now })).toBe("tomorrow");
    expect(createCalendar(i18n).relative(date, { now, unit: "day", timeZone: "UTC" })).toBe(
      "today"
    );
  });

  it("use the currency with its short symbol", async () => {
    const i18n = await setup({ lang: "uk" });
    const text = (value: string) => value.replace(/\s/g, " ");
    expect(text(i18n.currency(500))).toBe("500,00 ₴");
    expect(text(i18n.currency(50050, { minor: true }))).toBe("500,50 ₴");
    expect(text(i18n.currency(5, { currency: "USD" }))).toBe("5,00 USD");
    expect(text(i18n.currency(500, "USD", { minor: true }))).toBe("5,00 USD");
    expect(text(i18n.currency(5, { currencyDisplay: "code" }))).toBe("5,00 UAH");
  });

  it("require a currency", async () => {
    const i18n = await setup({ currency: undefined });
    expect(() => i18n.currency(5)).toThrow("No currency");
  });

  it("can be changed and are passed to the browser", async () => {
    const i18n = await setup();
    const changed = vi.fn();
    i18n.on("messagesChanged", changed);
    i18n.setDefaults({ currency: "EUR" });
    i18n.setDefaults({ timeZone: "America/New_York" });
    expect(changed).toHaveBeenCalledTimes(2);
    const client = create({ initialState: JSON.parse(serializeState(i18n.getState())) });
    expect([client.currency(5), client.d(date, "time")]).toEqual(["€5.00", "5:30 PM"]);
  });

  it("support named formats", async () => {
    const i18n = await setup({
      formats: {
        number: {
          price: { style: "currency", maximumFractionDigits: 0 },
          share: { style: "percent" },
        },
        date: { short: { day: "numeric", month: "short" } },
      },
    });
    expect(i18n.n(500, "price")).toBe("₴500");
    expect(i18n.n(0.25, "share")).toBe("25%");
    expect(i18n.d(date, "short")).toBe("Dec 28");
    expect(console.warn).not.toHaveBeenCalled();
    expect([i18n.n(5, "nope"), i18n.d(date, "nope")]).toEqual(["5", "12/28/2026"]);
    expect(console.warn).toHaveBeenCalledWith('[swift-i18n] Unknown date format "nope"');
  });
});

describe("calendar and sorting", () => {
  it("follow the language", async () => {
    const i18n = create();
    await i18n.init();
    const calendar = createCalendar(i18n);
    expect([calendar.firstDayOfWeek(), calendar.weekdays()[0].name, calendar.months()[0]]).toEqual([
      0,
      "Sunday",
      "January",
    ]);
    await i18n.changeLanguage("uk");
    expect([
      calendar.firstDayOfWeek(),
      calendar.weekdays("short")[0].name,
      calendar.months()[0],
    ]).toEqual([1, "пн", "січень"]);
    const names = ["Яна", "Їжак", "Ігор", "Єва", "Ґалаґан", "Гай"];
    expect(names.sort((a, b) => i18n.compare(a, b))).toEqual([
      "Гай",
      "Ґалаґан",
      "Єва",
      "Ігор",
      "Їжак",
      "Яна",
    ]);
    expect(i18n.compare("Зал 10", "Зал 9", { numeric: true })).toBe(1);
  });

  it("can start the week with another day", () => {
    expect(createCalendar(create({ firstDayOfWeek: 6 })).weekdays()[0].day).toBe(6);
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

describe("ordinal", () => {
  const forms = {
    en: {
      place_ordinal_one: "{count}st in {race}",
      place_ordinal_two: "{count}nd in {race}",
      place_ordinal_few: "{count}rd in {race}",
      place_ordinal_other: "{count}th in {race}",
      seat: "Seat",
      seat_other: "Seats",
    },
    uk: { place_ordinal_few: "{count}-є у {race}", place_ordinal_other: "{count}-е у {race}" },
  } as Record<string, any>;

  it("selects the form for a position", async () => {
    const i18n = create({ loader: async (lang) => forms[lang] });
    await i18n.init();
    const place = (count: number) => i18n.ordinal("place", count, { race: "A" });
    expect([1, 2, 3, 4, 11, 21, 103].map(place)).toEqual(
      ["1st", "2nd", "3rd", "4th", "11th", "21st", "103rd"].map((text) => `${text} in A`)
    );
    await i18n.changeLanguage("uk");
    expect([3, 5].map(place)).toEqual(["3-є у A", "5-е у A"]);
  });

  it("does not use messages that are not positions", async () => {
    const i18n = create({ loader: async (lang) => forms[lang] });
    await i18n.init();
    expect(i18n.ordinal("seat", 5)).toBe("seat");
  });
});

describe("context", () => {
  const variants = {
    en: { added: "{name} added", like: "Like", photos_one: "a photo", photos_other: "photos" },
    uk: {
      added: "{name} додає",
      "added@female": "{name} додала",
      "added@male": "{name} додав",
      photos_one: "{count} фото",
      photos_few: "{count} фото",
      photos_many: "{count} фото",
      "photos@female_one": "її {count} фото",
      "photos@female_many": "її {count} фото",
      "photos@all": "усі фото",
    },
  } as Record<string, any>;

  it("prefers the variant and falls back to the neutral message", async () => {
    const onMissing = vi.fn();
    const i18n = create({
      lang: "uk",
      fallbackLang: "en",
      onMissing,
      loader: async (lang) => variants[lang],
    });
    await i18n.init();
    const added = (context?: string) => i18n.t("added", { name: "Ін" }, { context });
    expect([added("female"), added("male"), added("other"), added("")]).toEqual([
      "Ін додала",
      "Ін додав",
      "Ін додає",
      "Ін додає",
    ]);
    expect(onMissing).not.toHaveBeenCalled();
    expect(i18n.t("like", undefined, { context: "female" })).toBe("Like");
  });

  it("works with plural forms", async () => {
    const i18n = create({ lang: "uk", loader: async (lang) => variants[lang] });
    await i18n.init();
    const photos = (count: number, context: string) =>
      i18n.plural("photos", count, {}, { context });
    expect(photos(5, "female")).toBe("її 5 фото");
    expect(photos(3, "female")).toBe("3 фото"); // no such form for the variant
    expect(photos(3, "all")).toBe("усі фото");
    expect(i18n.rich("photos", {}, 1, { context: "female" })).toEqual(["її 1 фото"]);
  });
});

describe("onMissing", () => {
  it("reports every key once per language, even without warnings", async () => {
    const onMissing = vi.fn();
    const i18n = create({ lang: "uk", fallbackLang: "en", warnOnMissing: false, onMissing });
    i18n.t("nope"); // nothing is loaded yet
    expect(onMissing).not.toHaveBeenCalled();
    await i18n.init();
    for (let render = 0; render < 3; render++) {
      i18n.t("a");
      i18n.t("c");
      i18n.t("nope");
      i18n.plural("cats", 5);
    }
    expect(onMissing.mock.calls).toEqual([
      [{ key: "c", lang: "uk", usedLang: "en" }],
      [{ key: "nope", lang: "uk", usedLang: undefined }],
      [{ key: "cats", lang: "uk", usedLang: "en" }],
    ]);
    expect(console.warn).not.toHaveBeenCalled();
    await i18n.changeLanguage("en");
    i18n.t("nope");
    expect(onMissing).toHaveBeenLastCalledWith({ key: "nope", lang: "en", usedLang: undefined });
  });

  it("does not break rendering when it throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("offline");
    const i18n = create({
      onMissing: () => {
        throw failure;
      },
    });
    await i18n.init();
    expect(i18n.t("nope")).toBe("nope");
    expect(error).toHaveBeenCalledWith(failure);
  });
});

describe("exists", () => {
  it("checks the current language with its fallbacks, or one language", async () => {
    const onMissing = vi.fn();
    const i18n = create({ lang: "uk", fallbackLang: "en", onMissing });
    await i18n.init();
    expect(["a", "c", "nope", "a.b", "onlyEmpty"].map((key) => i18n.exists(key))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    expect([i18n.exists("c", "uk"), i18n.exists("c", "en"), i18n.exists("c", "de")]).toEqual([
      false,
      true,
      false,
    ]);
    expect(onMissing).not.toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
  });
});

describe("messages that the Vite plugin adds to a language", () => {
  it("are found when only a namespace has them", async () => {
    const extra = (messages: object) => ({ "@fallback": { lang: "en", messages } });
    const parts: Record<string, any> = {
      shop: { title: "Крамниця", ...extra({ cart: "Cart" }) },
      blog: extra({ title: "Blog" }),
    };
    const i18n = create({
      lang: "uk",
      loader: async () => ({ a: "a uk" }),
      namespaceLoader: async (_, name) => parts[name],
    });
    await i18n.init();
    await i18n.loadNamespace("shop");
    await i18n.loadNamespace("blog");
    expect(["shop.title", "shop.cart", "blog.title"].map((key) => i18n.t(key))).toEqual([
      "Крамниця",
      "Cart",
      "Blog",
    ]);
  });
});

describe("custom compiler with rich results", () => {
  it("are returned as they are", async () => {
    const parts = ["Hello, ", { type: "b" }];
    const i18n = create({ escapeParameter: true, messageCompiler: () => () => parts as any });
    await i18n.init();
    expect(i18n.t("a", {})).toBe(parts);
  });
});

describe("remembered messages", () => {
  it("are forgotten when anything changes", async () => {
    const namespaceLoader = async (lang: string) => ({ title: `shop ${lang}`, link: "@:a" });
    const i18n = create({ namespaceLoader });
    await i18n.init();
    const read = () => [
      i18n.t("a"),
      i18n.plural("cats", 1),
      i18n.t("shop.title"),
      i18n.t("shop.link"),
    ];
    expect(read()).toEqual(["a en", "1 cat", "shop.title", "shop.link"]);
    await i18n.loadNamespace("shop");
    expect(read()).toEqual(["a en", "1 cat", "shop en", "a en"]);
    i18n.setMessages("en", { a: "new", cats_one: "one" });
    expect(read()).toEqual(["new", "one", "shop en", "new"]);
    await i18n.changeLanguage("uk");
    expect(read()).toEqual(["a uk", "cats", "shop uk", "a uk"]);
    await i18n.changeLanguage("en");
    expect(read()).toEqual(["new", "one", "shop en", "new"]);
  });

  it("do not mix contexts, counts and values", async () => {
    const loader = async () => ({
      x: "x {v}",
      "x@f": "f {v}",
      x_one: "one",
      x_other: "{count} {v}",
    });
    const i18n = create({ loader });
    await i18n.init();
    for (let round = 0; round < 2; round++) {
      expect(i18n.t("x", { v: 1 })).toBe("x 1");
      expect(i18n.t("x", { v: 2 })).toBe("x 2");
      expect(i18n.t("x")).toBe("x {v}");
      expect(i18n.t("x", { v: 1 }, { context: "f" })).toBe("f 1");
      expect(i18n.plural("x", 1)).toBe("one");
      expect(i18n.plural("x", 5, { v: "a" })).toBe("5 a");
      expect(i18n.plural("x", 5, { v: "a" }, { context: "f" })).toBe("f a");
      expect(i18n.ordinal("x", 5)).toBe("x");
    }
  });

  it("do not take all the memory", async () => {
    const i18n = create();
    await i18n.init();
    for (let count = 0; count < 5200; count++) i18n.plural("cats", count);
    expect([i18n.plural("cats", 1), i18n.plural("cats", 3)]).toEqual(["1 cat", "3 cats"]);
  });
});

describe("incomplete setups", () => {
  it("explains that a language cannot be loaded without a loader", async () => {
    const initialState = { lang: "en", messages: { en: { a: "a" } }, namespaces: [] };
    const i18n = new SwiftI18n({ defaultLang: "en", initialState });
    await i18n.init();
    expect(i18n.t("a")).toBe("a");
    await expect(i18n.changeLanguage("uk")).rejects.toThrow("No loader provided");
  });

  it("treats an empty namespace as loaded", async () => {
    const namespaceLoader = vi.fn(async () => undefined as any);
    const i18n = create({ namespaceLoader });
    await i18n.init();
    await i18n.loadNamespace("shop");
    await i18n.loadNamespace("shop");
    expect(i18n.t("shop.title")).toBe("shop.title");
    expect(namespaceLoader).toHaveBeenCalledTimes(1);
  });

  it("returns only loaded languages in the state", () => {
    expect(create({ fallbackLang: "uk" }).getState().messages).toEqual({});
  });

  it("shows the key of a missing rich message", async () => {
    const i18n = create();
    await i18n.init();
    expect(i18n.rich("nope")).toEqual(["nope"]);
    const values = { user: { toString: () => "Al" }, tag: "<b>" };
    i18n.setMessages("en", { m: "{user} {tag}" });
    expect(i18n.rich("m", values)).toEqual(["Al <b>"]);
  });

  it("uses defaultLang when the browser does not tell its language", () => {
    document.cookie = "swift_i18n_lang=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    const language = vi.spyOn(navigator, "language", "get");
    vi.spyOn(navigator, "languages", "get").mockReturnValue([]);
    for (const value of [undefined, ""]) {
      language.mockReturnValue(value as string);
      const options = { defaultLang: "uk", loader: async () => ({}) };
      expect(new SwiftI18n(options).lang).toBe("uk");
      expect(new SwiftI18n({ ...options, supportedLangs: ["en", "uk"] }).lang).toBe("uk");
    }
  });
});

describe("setMessages", () => {
  it("adds a language that was not loaded", async () => {
    const i18n = create();
    await i18n.init();
    i18n.setMessages("de", { a: "a de" });
    await i18n.changeLanguage("de");
    expect(i18n.t("a")).toBe("a de");
  });

  it("replaces messages and keeps loaded namespaces", async () => {
    const i18n = create({ namespaces: ["shop"], namespaceLoader: async () => ({ title: "Shop" }) });
    await i18n.init();
    const changed = vi.fn();
    i18n.on("messagesChanged", changed);
    i18n.setMessages("en", { a: "new" });
    expect([i18n.t("a"), i18n.t("b"), i18n.t("shop.title")]).toEqual(["new", "b", "Shop"]);
    i18n.setMessages("en", { title: "Store" }, "shop");
    expect([i18n.t("a"), i18n.t("shop.title")]).toEqual(["new", "Store"]);
    expect(changed).toHaveBeenCalledTimes(2);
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
