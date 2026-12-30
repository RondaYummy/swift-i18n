import { beforeEach, describe, expect, it, vi } from "vitest";
import { SwiftI18n } from "./i18n.js";
import type { Options } from "./types/index.js";

const messages: Record<string, any> = {
  en: {
    hi: "Hello",
    cats_one: "{count} cat",
    cats_other: "{count} cats",
    dogs_one: "{count} dog",
    dogs_other: "{count} dogs",
    fish: "{count} fish",
  },
  uk: {
    hi: "Привіт",
    cats_one: "{count} кіт",
    cats_few: "{count} коти",
    cats_many: "{count} котів",
  },
  de: { hi: "Hallo" },
};

/** A loader whose requests finish only when the test says so. */
function manualLoader() {
  const requests: Record<string, { resolve: () => void; reject: () => void }> = {};
  const loader = vi.fn(
    (lang: string) =>
      new Promise<any>((resolve, reject) => {
        requests[lang] = {
          resolve: () => resolve(messages[lang]),
          reject: () => reject(new Error("offline")),
        };
      })
  );
  return { loader, requests };
}

const create = (options: Partial<Options> = {}) =>
  new SwiftI18n({ defaultLang: "en", loader: async (lang) => messages[lang], ...options });

beforeEach(() => {
  localStorage.clear();
  document.cookie = "swift_i18n_lang=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("caching", () => {
  it("loads every language once", async () => {
    const loader = vi.fn(async (lang: string) => messages[lang]);
    const i18n = create({ loader, fallbackLang: "en" });
    await i18n.init("en");
    for (const lang of ["uk", "en", "uk"]) await i18n.changeLanguage(lang);
    expect(loader.mock.calls).toEqual([["en"], ["uk"]]);
    expect(i18n.t("hi")).toBe("Привіт");
  });

  it("load() refreshes the messages", async () => {
    const loader = vi.fn(async () => ({ hi: "old" }));
    const i18n = create({ loader });
    await i18n.init("en");
    loader.mockResolvedValue({ hi: "new" });
    await i18n.load("en");
    expect(i18n.t("hi")).toBe("new");
  });
});

describe("concurrent language changes", () => {
  async function setup() {
    const { loader, requests } = manualLoader();
    const i18n = create({ loader });
    const ready = i18n.init("en");
    requests.en.resolve();
    await ready;
    const changed: string[] = [];
    i18n.on("languageChanged", (lang: string) => changed.push(lang));
    return { i18n, loader, requests, changed };
  }

  it("keeps the last requested language when an older request finishes later", async () => {
    const { i18n, requests, changed } = await setup();
    const both = [i18n.changeLanguage("uk"), i18n.changeLanguage("de")];
    requests.de.resolve();
    await both[1];
    requests.uk.resolve();
    await both[0];
    expect(i18n.lang).toBe("de");
    expect(changed).toEqual(["de"]);
    expect(localStorage.getItem("swift_i18n_lang")).toBe("de");
  });

  it("can return to the current language while another one is loading", async () => {
    const { i18n, requests } = await setup();
    const uk = i18n.changeLanguage("uk");
    await i18n.changeLanguage("en");
    requests.uk.resolve();
    await uk;
    expect(i18n.lang).toBe("en");
  });

  it("shares one request between repeated calls", async () => {
    const { i18n, loader, requests } = await setup();
    const calls = [i18n.changeLanguage("uk"), i18n.changeLanguage("uk")];
    requests.uk.resolve();
    await calls[1];
    expect(i18n.lang).toBe("uk");
    await calls[0];
    expect(loader).toHaveBeenCalledTimes(2); // en, uk
  });

  it("keeps the current language after an error and allows a retry", async () => {
    const { i18n, requests } = await setup();
    const failed = i18n.changeLanguage("uk");
    requests.uk.reject();
    await expect(failed).rejects.toThrow("offline");
    expect(i18n.lang).toBe("en");
    const retry = i18n.changeLanguage("uk");
    requests.uk.resolve();
    await retry;
    expect(i18n.lang).toBe("uk");
  });
});

describe("a language change from inside the loader", () => {
  it("wins over the request that is being loaded", async () => {
    const i18n: SwiftI18n = create({
      loader: async (lang) => {
        if (lang === "uk") void i18n.changeLanguage("en");
        return messages[lang];
      },
    });
    await i18n.init("de");
    await i18n.load("en");
    await i18n.changeLanguage("uk");
    expect(i18n.lang).toBe("en");
  });
});

describe("failed requests that are not needed anymore", () => {
  it("do not affect the language that was requested later", async () => {
    const { loader, requests } = manualLoader();
    const i18n = create({ loader });
    const failed = i18n.init("uk");
    const latest = i18n.changeLanguage("de");
    requests.uk.reject();
    await expect(failed).rejects.toThrow("offline");
    requests.de.resolve();
    await latest;
    expect(i18n.t("hi")).toBe("Hallo");
  });

  it("do not remove a newer request for the same language", async () => {
    const { loader, requests } = manualLoader();
    const i18n = create({ loader });
    const failed = i18n.load("uk");
    const { reject } = requests.uk;
    const latest = i18n.load("uk");
    reject();
    await expect(failed).rejects.toThrow("offline");
    requests.uk.resolve();
    await latest;
    expect(i18n.t("hi")).toBe("Привіт");
  });
});

describe("plural with fallbackLang", () => {
  it.each([
    ["cats", 5, "5 котів"],
    ["cats", 21, "21 кіт"],
    ["dogs", 1, "1 dog"],
    ["dogs", 5, "5 dogs"],
    ["dogs", 21, "21 dogs"],
    ["fish", 5, "5 fish"],
    ["nope", 5, "nope"],
  ])("%s, %i -> %s", async (key, count, expected) => {
    const i18n = create({ fallbackLang: "en" });
    await i18n.init("uk");
    expect(i18n.plural(key, count)).toBe(expected);
  });

  it("passes the language of the message to a custom compiler", async () => {
    const i18n = create({
      fallbackLang: "en",
      messageCompiler:
        (message, { locale }) =>
        () =>
          `${locale}: ${message}`,
    });
    await i18n.init("uk");
    expect(i18n.plural("dogs", 21)).toBe("en: {count} dogs");
    expect(i18n.t("fish", { count: 1 })).toBe("en: {count} fish");
    expect(i18n.t("hi", {})).toBe("uk: Привіт");
  });
});

describe("language from the cookie", () => {
  it.each(["zz", "%E0%A4%A"])("ignores %s", (value) => {
    document.cookie = `swift_i18n_lang=${value}; path=/`;
    localStorage.setItem("swift_i18n_lang", "uk");
    expect(create({ supportedLangs: ["en", "uk"] }).lang).toBe("uk");
  });
});

describe("keys that lead nowhere", () => {
  it.each(["hi.x", "hi.length", "constructor.name", "toString"])("%s", async (key) => {
    const i18n = create({ fallbackLang: "de" });
    await i18n.init("en");
    expect(i18n.t(key)).toBe(key);
  });
});

describe("a detected language without messages", () => {
  /** Like `import()` of a file that does not exist. */
  const loader = vi.fn(async (lang: string) => {
    if (!messages[lang]) throw new Error(`Cannot find ${lang}.json`);
    return messages[lang];
  });
  const browser = (lang: string) => vi.spyOn(navigator, "language", "get").mockReturnValue(lang);

  it("is replaced by the default language", async () => {
    browser("fr-FR");
    const i18n = create({ loader, fallbackLang: "en" });
    await i18n.init();
    expect(i18n.lang).toBe("en");
    expect(i18n.t("hi")).toBe("Hello");
    expect(document.documentElement.lang).toBe("en");
  });

  it("does not overwrite the saved language", async () => {
    localStorage.setItem("swift_i18n_lang", "fr");
    const i18n = create({ loader });
    await i18n.init();
    expect(i18n.lang).toBe("en");
    expect(localStorage.getItem("swift_i18n_lang")).toBe("fr");
  });

  it("fails if the default language cannot be loaded either", async () => {
    browser("fr-FR");
    const i18n = create({ loader, defaultLang: "xx" });
    await expect(i18n.init()).rejects.toThrow("xx.json");
  });

  it("fails if the default language itself cannot be loaded", async () => {
    browser("xx");
    const i18n = create({ loader, defaultLang: "xx" });
    await expect(i18n.init()).rejects.toThrow("xx.json");
  });

  it("is not replaced if the application chose it", async () => {
    await expect(create({ loader, lang: "fr" }).init()).rejects.toThrow("fr.json");
    await expect(create({ loader }).init("fr")).rejects.toThrow("fr.json");
  });

  it("does not override a language requested during init()", async () => {
    browser("fr-FR");
    const i18n = create({ loader });
    const failed = i18n.init();
    const chosen = i18n.changeLanguage("uk");
    await expect(failed).rejects.toThrow("fr.json");
    await chosen;
    expect(i18n.lang).toBe("uk");
  });
});
