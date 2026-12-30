import * as React from "react";
import { createRoot } from "react-dom/client";
import * as TestUtils from "react-dom/test-utils";
import { createApp, h, version } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SwiftI18n } from "./i18n.js";
import { getDirection, matchLanguage } from "./locale.js";
import { createReactI18n } from "./plugins/react-plugin.js";
import { createVueI18n, useI18n } from "./plugins/vue-plugin.js";
import { detectRequestLanguage } from "./server.js";
import type { Options } from "./types/index.js";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
// React before 18.3 has `act` only in the test utilities
const act: typeof React.act = (React as any).act ?? TestUtils.act;

const messages: Record<string, any> = {
  en: { hi: "Hi {name}", items_zero: "no items", items_one: "1 item", items_other: "many" },
  ar: { hi: "مرحبا {name}" },
  uk: { hi: "Привіт {name}", items_one: "{count} річ", items_many: "{count} речей" },
};

async function create(options: Partial<Options> = {}) {
  const i18n = new SwiftI18n({
    defaultLang: "en",
    lang: "en",
    loader: async (lang) => messages[lang],
    ...options,
  });
  await i18n.init();
  return i18n;
}

beforeEach(() => {
  localStorage.clear();
  document.cookie = "swift_i18n_lang=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  document.cookie = "app.lang=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  document.documentElement.removeAttribute("lang");
  document.documentElement.removeAttribute("dir");
  vi.restoreAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("locale negotiation", () => {
  it.each([
    ["zh-Hant-HK", ["zh-CN", "zh-TW", "en"], "zh-TW"],
    ["zh-HK", ["zh", "zh-TW"], "zh-TW"],
    ["zh-SG", ["zh-TW", "zh-CN"], "zh-CN"],
    ["zh-TW", ["zh-CN"], "zh-CN"], // another script is better than another language
    ["sr-Latn-RS", ["sr-Cyrl", "sr-Latn"], "sr-Latn"],
    ["en-Latn-GB", ["en-US", "en-GB"], "en-GB"],
    ["en-AU", ["en-US", "en"], "en"],
    ["no", ["en", "nb"], "nb"],
    ["iw-IL", ["en", "he"], "he"],
    ["in", ["en", "id"], "id"],
    ["fr", ["not a locale", "en"], undefined],
  ])("%s among %j is %s", (wanted, supported, expected) => {
    expect(matchLanguage([wanted], supported)).toBe(expected);
  });

  it("matches names that are not locales", () => {
    expect(matchLanguage(["en_US.UTF-8"], ["en_US.UTF-8"])).toBe("en_US.UTF-8");
  });
});

describe("zero and keys with dots", () => {
  it("prefers _zero for no items", async () => {
    const i18n = await create();
    expect([0, 1, 2].map((count) => i18n.plural("items", count))).toEqual([
      "no items",
      "1 item",
      "many",
    ]);
    // Without "_zero" the usual form of the language is used
    await i18n.changeLanguage("uk");
    expect(i18n.plural("items", 0)).toBe("0 речей");
  });

  it("finds a key that has dots in its name", async () => {
    const i18n = await create({
      loader: async () => ({ "a.b": "flat", ns: { "c.d": "inside" }, a: { c: "nested" } }),
    });
    expect([i18n.t("a.b"), i18n.t("ns.c.d"), i18n.t("a.c")]).toEqual(["flat", "inside", "nested"]);
    expect(i18n.exists("a.b")).toBe(true);
  });
});

describe("right-to-left languages", () => {
  it("knows the direction", async () => {
    expect(["ar", "he", "fa-IR", "uk", "az-Arab", "?"].map(getDirection)).toEqual([
      "rtl",
      "rtl",
      "rtl",
      "ltr",
      "rtl",
      "ltr",
    ]);
    const i18n = await create({ lang: "ar" });
    expect(i18n.dir).toBe("rtl");
    expect(document.documentElement.dir).toBe("");
  });

  it("sets the attributes of the page that were asked for", async () => {
    const i18n = await create({ htmlDir: true, htmlLang: false });
    await i18n.changeLanguage("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.getAttribute("lang")).toBeNull();
    await i18n.changeLanguage("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("isolates text values if asked", async () => {
    const i18n = await create({ lang: "ar", isolate: true });
    expect(i18n.t("hi", { name: "+380 50" })).toBe("مرحبا \u2068+380 50\u2069");
    expect(i18n.t("hi", { name: 5 })).toBe("مرحبا 5");
    expect((await create({ lang: "ar" })).t("hi", { name: "A" })).toBe("مرحبا A");
  });
});

describe("storage of the language", () => {
  it("uses another name", async () => {
    const options = { storage: "app.lang", supportedLangs: ["en", "uk"] };
    await (await create(options)).changeLanguage("uk");
    expect(localStorage.getItem("app.lang")).toBe("uk");
    expect(localStorage.getItem("swift_i18n_lang")).toBeNull();
    expect(document.cookie).toContain("app.lang=uk");
    expect((await create({ ...options, lang: undefined })).lang).toBe("uk");
    const request = { supportedLangs: ["en", "uk"], defaultLang: "en" };
    expect(
      detectRequestLanguage({
        ...request,
        cookie: "appXlang=en; app.lang=uk",
        cookieName: "app.lang",
      })
    ).toBe("uk");
  });

  it("can be turned off", async () => {
    localStorage.setItem("swift_i18n_lang", "uk");
    const i18n = await create({ storage: false, lang: undefined, supportedLangs: ["en", "uk"] });
    expect(i18n.lang).toBe("en");
    await i18n.changeLanguage("uk");
    await i18n.changeLanguage("en");
    expect(localStorage.getItem("swift_i18n_lang")).toBe("uk");
    expect(document.cookie).not.toContain("swift_i18n_lang");
  });

  it("can be a storage of the application", async () => {
    const set = vi.fn();
    const i18n = await create({
      storage: { get: () => "uk", set },
      lang: undefined,
      supportedLangs: ["en", "uk"],
    });
    expect(i18n.lang).toBe("uk");
    await i18n.changeLanguage("en");
    expect(set).toHaveBeenLastCalledWith("en");
    expect(localStorage.getItem("swift_i18n_lang")).toBeNull();
  });

  it("does not stop the application when it fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = () => {
      throw new Error("denied");
    };
    const i18n = await create({
      storage: { get: broken, set: broken },
      lang: undefined,
      supportedLangs: ["en", "uk"],
    });
    await i18n.changeLanguage("uk");
    expect(i18n.lang).toBe("uk");
    expect(error).toHaveBeenCalled();
  });
});

describe("dispose", () => {
  const listeners = (i18n: SwiftI18n) =>
    Object.values(i18n)
      .find((value) => value instanceof Map && value.has("languageChanged"))
      .get("languageChanged").size;

  it("detaches the React provider", async () => {
    const i18n = await create();
    const providers = [createReactI18n(i18n), createReactI18n(i18n)];
    expect(listeners(i18n)).toBe(2);
    providers.forEach((provider) => provider.dispose());
    expect(listeners(i18n)).toBe(0);
    // A provider that is still rendered has its own subscription
    const root = createRoot(document.createElement("div"));
    const Provider = createReactI18n(i18n);
    await act(async () => root.render(React.createElement(Provider)));
    await act(async () => root.unmount());
    Provider.dispose();
    expect(listeners(i18n)).toBe(0);
  });

  // Vue before 3.5 does not tell when an application is unmounted
  const [major, minor] = version.split(".").map(Number);
  const itTellsOfUnmount = it.runIf(major > 3 || minor >= 5);

  itTellsOfUnmount("detaches the Vue plugin when its last application is unmounted", async () => {
    const i18n = await create();
    const plugin = createVueI18n(i18n);
    const element = document.createElement("div");
    const component = {
      setup() {
        const { t } = useI18n();
        return () => h("p", t("hi", { name: "A" }));
      },
    };
    const first = createApp(component).use(plugin);
    const second = createApp(component).use(plugin);
    first.mount(document.createElement("div"));
    second.mount(element);
    first.unmount();
    expect(listeners(i18n)).toBe(1);
    second.unmount();
    expect(listeners(i18n)).toBe(0);
    // Used again, it follows the instance again
    await i18n.changeLanguage("uk");
    const third = createApp(component).use(plugin);
    third.mount(element);
    expect(element.textContent).toBe("Привіт A");
    third.unmount();
    plugin.dispose();
  });
});

describe("warnings", () => {
  it("are printed once", async () => {
    const i18n = await create({ lang: "uk", fallbackLang: "en" });
    const warn = vi.spyOn(console, "warn").mockClear();
    for (let render = 0; render < 3; render++) {
      i18n.t("nope");
      i18n.plural("nope", render);
      i18n.plural("items", 2);
    }
    const printed = warn.mock.calls.map(([message]) => message);
    expect(printed).toEqual([...new Set(printed)]);
    expect(printed.length).toBeGreaterThan(0);
  });

  it("do not grow without a limit", async () => {
    const i18n = await create();
    const warn = vi.spyOn(console, "warn").mockClear();
    for (let key = 0; key <= 1000; key++) i18n.t(`nope${key}`);
    i18n.t("nope0");
    expect(warn).toHaveBeenCalledTimes(1002);
  });
});

describe("messageCompiler", () => {
  it("creates the function of a message once, also for calls without variables", async () => {
    const compiler = vi.fn((message: unknown) => () => `[${message}]`);
    const i18n = await create({ messageCompiler: compiler });
    expect(i18n.t("hi")).toBe("[Hi {name}]");
    expect(i18n.t("hi", { name: "A" })).toBe("[Hi {name}]");
    expect(i18n.t("hi", { name: "B" })).toBe("[Hi {name}]");
    expect(compiler).toHaveBeenCalledTimes(1);
    i18n.setMessages("en", { hi: "New" });
    expect(i18n.t("hi")).toBe("[New]");
  });
});
