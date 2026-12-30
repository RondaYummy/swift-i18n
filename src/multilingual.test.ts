import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCalendar } from "./calendar.js";
import { SwiftI18n } from "./i18n.js";
import { detectRequestLanguage } from "./server.js";
import type { Options } from "./types/index.js";

const messages: Record<string, any> = {
  en: { hi: "Hello {name}", n_one: "one", n_other: "other", p_ordinal_other: "{count}th" },
  uk: { hi: "Привіт, {name}" },
  pl: { hi: "Cześć, {name}" },
};
const create = (options: Partial<Options> = {}) =>
  new SwiftI18n({
    defaultLang: "en",
    supportedLangs: ["en", "uk", "pl"],
    loader: async (lang) => messages[lang],
    ...options,
  });
const stored = () => [
  /swift_i18n_lang=(\w+)/.exec(document.cookie)?.[1],
  localStorage.getItem("swift_i18n_lang") ?? undefined,
];
const nothing = [undefined, undefined];

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.cookie = "swift_i18n_lang=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  document.documentElement.lang = "";
});

describe("intlLocales", () => {
  const intlLocales = { en: "en-GB" };
  const date = "2026-12-31";

  it("formats by the locale of the option and keeps the language", async () => {
    const i18n = create({ lang: "en", intlLocales, currency: "USD" });
    await i18n.init();
    expect(i18n.d(date)).toBe("31/12/2026");
    expect(i18n.currency(5, { currencyDisplay: "symbol" })).toBe("US$5.00");
    expect([i18n.lang, i18n.intlLocale]).toEqual(["en", "en-GB"]);
    expect(stored()).toEqual(["en", "en"]);
    expect(document.documentElement.lang).toBe("en");
  });

  it("changes nothing without the option or for other languages", async () => {
    const plain = create({ lang: "en", currency: "USD" });
    expect(plain.d(date)).toBe("12/31/2026");
    expect(plain.currency(5, { currencyDisplay: "symbol" })).toBe("$5.00");
    expect(create({ lang: "uk", intlLocales }).d(date)).toBe("31.12.2026");
    expect(create({ lang: "zh_CN" }).intlLocale).toBe("zh-CN");
  });

  it("does not mix the locales of simultaneous instances", () => {
    const [british, american] = [create({ lang: "en", intlLocales }), create({ lang: "en" })];
    for (let round = 0; round < 2; round++) {
      expect(british.d(date)).toBe("31/12/2026");
      expect(american.d(date)).toBe("12/31/2026");
    }
  });

  it("is used by numbers, sorting and plural forms", async () => {
    // The locales differ from the language, so that each result shows which one was used
    const i18n = create({ lang: "en", intlLocales: { en: "de_DE" } });
    await i18n.init();
    expect(i18n.n(1234.5)).toBe("1.234,5");
    expect(i18n.ordinal("p", 1)).toBe("1th"); // German has only "other"
    const swedish = create({ lang: "en", intlLocales: { en: "sv" } });
    expect(swedish.compare("ä", "z")).toBeGreaterThan(0);
    expect(create({ lang: "en" }).compare("ä", "z")).toBeLessThan(0);
    const japanese = create({ lang: "en", intlLocales: { en: "ja" } });
    await japanese.init();
    expect(japanese.plural("n", 1)).toBe("other");
  });

  it("is used by the calendar", () => {
    const at = { now: "2026-12-27", unit: "day" } as const;
    const calendar = (options?: Partial<Options>) => createCalendar(create(options));
    expect(calendar({ lang: "en", intlLocales }).firstDayOfWeek()).toBe(1);
    expect(calendar({ lang: "en" }).firstDayOfWeek()).toBe(0);
    expect(calendar({ lang: "en", intlLocales }).weekdays()[0].name).toBe("Monday");
    const german = calendar({ lang: "en", intlLocales: { en: "de" } });
    expect(german.months()[0]).toBe("Januar");
    expect(german.relative("2026-12-28", at)).toBe("morgen");
  });

  it("is passed to the message compiler, also for a fallback language", async () => {
    const messageCompiler = vi.fn(() => () => "x");
    const i18n = create({ lang: "pl", fallbackLang: "en", intlLocales, messageCompiler });
    await i18n.init();
    i18n.t("hi", { name: "Al" });
    i18n.t("n_one", { name: "Al" });
    const locales = messageCompiler.mock.calls.map((args: any[]) => args[1].locale);
    expect(locales).toEqual(["pl", "en-GB"]);
  });
});

describe("persist", () => {
  it("remembers a detected language by default", async () => {
    await create({ lang: "uk" }).init();
    expect(stored()).toEqual(["uk", "uk"]);
  });

  it.each([{ lang: "uk" }, {}])("choice: init() and load() remember nothing: %o", async (lang) => {
    const i18n = create({ ...lang, persist: "choice" });
    await i18n.init();
    await i18n.load("pl");
    expect(stored()).toEqual(nothing);
    expect(document.documentElement.lang).toBe("pl");
  });

  it("choice: remembers what a user selects", async () => {
    const i18n = create({ lang: "en", persist: "choice" });
    await i18n.init();
    await i18n.changeLanguage("uk");
    expect(stored()).toEqual(["uk", "uk"]);
  });

  it("choice: remembers a detected language when a user confirms it", async () => {
    const i18n = create({ lang: "en", persist: "choice" });
    const loading = i18n.init();
    await i18n.changeLanguage("en", { persist: false });
    await loading;
    expect(stored()).toEqual(nothing);
    await i18n.changeLanguage("en");
    expect(stored()).toEqual(["en", "en"]);
  });

  it.each(["always", "choice"] as const)("%s: can change without remembering", async (persist) => {
    const i18n = create({ lang: "en", persist });
    await i18n.init();
    const before = stored();
    await i18n.changeLanguage("uk", { persist: false }); // is loaded
    expect(i18n.lang).toBe("uk");
    await i18n.changeLanguage("en", { persist: false }); // is already there
    await i18n.changeLanguage("uk", { persist: false });
    expect(stored()).toEqual(before);
    expect(document.documentElement.lang).toBe("uk");
    await i18n.changeLanguage("uk");
    expect(stored()).toEqual(["uk", "uk"]);
  });

  it("remembers a language that is selected while it is loading", async () => {
    const i18n = create({ lang: "en", persist: "choice" });
    await i18n.init();
    const account = i18n.changeLanguage("uk", { persist: false });
    await Promise.all([account, i18n.changeLanguage("uk")]);
    expect(stored()).toEqual(["uk", "uk"]);
  });

  it("does not write again when the current language is selected", async () => {
    const i18n = create({ lang: "en" });
    await i18n.init();
    localStorage.clear();
    await i18n.changeLanguage("en");
    expect(stored()).toEqual(["en", undefined]);
  });
});

describe("languageAliases", () => {
  const detect = (acceptLanguage: string, supportedLangs = ["en", "uk"], cookie?: string) =>
    detectRequestLanguage({
      supportedLangs,
      defaultLang: "en",
      cookie,
      acceptLanguage,
      languageAliases: { ru: "uk" },
    });

  it.each([
    ["ru,en", "uk"],
    ["en,ru", "en"],
    ["ru-RU,en;q=0.9", "uk"],
    ["ru-UA", "uk"],
    ["en;q=0.5,ru;q=0.9", "uk"],
    ["en;q=0.9,ru;q=0.5", "en"],
    ["de,ru;q=0.5", "uk"],
    ["de", "en"],
  ])("on the server: %s -> %s", (header, lang) => {
    expect(detect(header)).toBe(lang);
  });

  it("does not replace a supported or a saved language", () => {
    expect(detect("ru", ["en", "uk", "ru"])).toBe("ru");
    expect(detect("ru-RU", ["en", "uk", "ru"])).toBe("ru");
    expect(detect("ru", ["en", "uk"], "swift_i18n_lang=en")).toBe("en");
    expect(detect("ru", ["en"])).toBe("en"); // nothing to replace it with
  });

  it("changes nothing without the option", () => {
    const options = { supportedLangs: ["en", "uk"], defaultLang: "uk" };
    expect(detectRequestLanguage({ ...options, acceptLanguage: "ru, en" })).toBe("en");
  });

  it("works in the browser", () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["ru-RU", "ru", "en"]);
    expect(create({ languageAliases: { ru: "uk" } }).lang).toBe("uk");
    expect(create().lang).toBe("en");
  });
});

describe("a hostile Accept-Language header", () => {
  const detect = (acceptLanguage: string) =>
    detectRequestLanguage({ supportedLangs: ["en", "uk"], defaultLang: "en", acceptLanguage });

  it("does not block the server", () => {
    const header = "a-".repeat(8000) + "a";
    const start = performance.now();
    expect(detect(header)).toBe("en");
    expect(performance.now() - start).toBeLessThan(100);
  });

  it("is read only up to 1024 characters", () => {
    expect(detect("xx,".repeat(400) + "uk")).toBe("en");
    expect(detect("uk," + "xx,".repeat(400))).toBe("uk");
  });

  it("ignores a language that the limit cuts in half", () => {
    // "uk-Latn" must not be read as "uk"
    expect(detect("x".repeat(1021) + ",uk-Latn")).toBe("en");
  });
});
