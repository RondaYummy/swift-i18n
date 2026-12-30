import * as React from "react";
import { createRoot } from "react-dom/client";
import * as TestUtils from "react-dom/test-utils";
import { createApp, h, version } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SwiftI18n } from "./i18n.js";
import { getDirection, matchLanguage } from "./locale.js";
import { createReactI18n } from "./plugins/react-plugin.js";
import { createVueI18n, Trans as VueTrans, useI18n } from "./plugins/vue-plugin.js";
import { detectRequestLanguage } from "./server.js";
import { findMissingMessages, parseMessages } from "./node/locales.js";
import { Trans } from "./plugins/react-plugin.js";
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

describe("a fallback language that cannot be loaded", () => {
  const failing = (broken: string[]) => async (lang: string) => {
    if (broken.includes(lang)) throw new Error(`no ${lang}.json`);
    return messages[lang];
  };

  it("does not stop the chosen language", async () => {
    const warn = vi.spyOn(console, "warn");
    const i18n = await create({ lang: "uk", fallbackLang: "xx", loader: failing(["xx"]) });
    expect([i18n.lang, i18n.t("hi", { name: "A" })]).toEqual(["uk", "Привіт A"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("no xx.json"));
    await i18n.changeLanguage("en");
    expect(i18n.lang).toBe("en");
  });

  it("is requested again later", async () => {
    const broken = ["en"];
    const i18n = await create({ lang: "uk", fallbackLang: "en", loader: failing(broken) });
    expect(i18n.t("items_zero")).toBe("items_zero");
    broken.pop();
    await i18n.load("uk");
    expect(i18n.t("items_zero")).toBe("no items");
  });

  it("does not hide that the chosen language cannot be loaded", async () => {
    const options = { lang: "uk", fallbackLang: "en", loader: failing(["uk"]) };
    await expect(create(options)).rejects.toThrow("no uk.json");
  });
});

describe("messages set while others are loading", () => {
  function deferred() {
    let release!: () => void;
    const promise = new Promise<void>((resolve) => (release = resolve));
    return { promise, release };
  }

  it("are kept when a namespace arrives", async () => {
    const slow = deferred();
    const i18n = await create({
      loader: async () => ({ a: "old" }),
      namespaceLoader: async () => {
        await slow.promise;
        return { b: "ns" };
      },
    });
    const loading = i18n.loadNamespace("shop");
    i18n.setMessages("en", { a: "new" });
    slow.release();
    await loading;
    expect([i18n.t("a"), i18n.t("shop.b")]).toEqual(["new", "ns"]);
  });

  it("include a namespace that is loading", async () => {
    const slow = deferred();
    const i18n = await create({
      namespaceLoader: async () => {
        await slow.promise;
        return { b: "loaded", "@fallback": { lang: "en", messages: { c: "base" } } };
      },
    });
    const loading = i18n.loadNamespace("shop", "blog");
    i18n.setMessages("en", { b: "set" }, "shop");
    slow.release();
    await loading;
    expect([i18n.t("shop.b"), i18n.t("blog.b"), i18n.t("blog.c")]).toEqual([
      "set",
      "loaded",
      "base",
    ]);
  });

  it("win over the messages that the loader returns later", async () => {
    const slow = deferred();
    const i18n = new SwiftI18n({
      defaultLang: "en",
      lang: "en",
      loader: async () => {
        await slow.promise;
        return { a: "old" };
      },
    });
    const loading = i18n.init();
    i18n.setMessages("en", { a: "new" });
    slow.release();
    await loading;
    expect(i18n.t("a")).toBe("new");
    // A later load is newer again
    await i18n.load("en");
    expect(i18n.t("a")).toBe("old");
  });
});

describe("keys of objects in a locale file", () => {
  it.each(["__proto__", "constructor.prototype", "constructor"])(
    "%s does not reach prototypes",
    (path) => {
      const json = path.split(".").reduceRight((value, key) => `{"${key}":${value}}`, `"yes"`);
      const base = parseMessages(`{"nested":${json === `"yes"` ? "{}" : json}}`, "en.json");
      const top = parseMessages(json.replace(`"yes"`, `{"polluted":"yes"}`), "en.json");
      for (const tree of [base, top]) {
        const missing = findMissingMessages("uk", {}, tree);
        expect(({} as any).polluted).toBeUndefined();
        expect((Object as any).polluted).toBeUndefined();
        expect((Object.prototype as any).yes).toBeUndefined();
        // The messages are kept as they are
        expect(JSON.stringify(missing)).toBe(JSON.stringify(tree));
      }
    }
  );
});

describe("<Trans> with a void element", () => {
  it("shows the text that a translation put inside it", async () => {
    const i18n = await create({ loader: async () => ({ a: "one<br>two</br>three<br/>" }) });
    const Provider = createReactI18n(i18n);
    const element = document.createElement("div");
    const root = createRoot(element);
    const components = { br: React.createElement("br") };
    await act(async () =>
      root.render(
        React.createElement(
          Provider,
          null,
          React.createElement(Trans, { keypath: "a", components })
        )
      )
    );
    expect(element.innerHTML).toBe("one<br>twothree<br>");
    await act(async () => root.unmount());
  });
});

describe("missing messages of one object", () => {
  it("are kept together", () => {
    const base = { page: { title: "Title", text: "Text" } };
    expect(findMissingMessages("uk", {}, base)).toEqual(base);
  });
});

describe("a listener that throws", () => {
  it("does not stop the other listeners or the change of the language", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const i18n = await create();
    const next = vi.fn();
    i18n.on("languageChanged", () => {
      throw new Error("broken listener");
    });
    i18n.on("languageChanged", next);
    await i18n.changeLanguage("uk");
    expect([i18n.lang, next.mock.calls]).toEqual(["uk", [["uk"]]]);
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: "broken listener" }));
  });

  it("added with once() can be removed with off()", async () => {
    const i18n = await create();
    const listener = vi.fn();
    i18n.once("languageChanged", listener);
    i18n.off("languageChanged", listener);
    await i18n.changeLanguage("uk");
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("languages named like properties of objects", () => {
  it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
    "%s is loaded like any other",
    async (lang) => {
      const loader = vi.fn(async (name: string) => {
        if (name === "en") return messages.en;
        throw new Error(`no ${name}.json`);
      });
      const i18n = await create({
        loader,
        fallbackLang: { default: "en" },
        intlLocales: { en: "en-GB" },
      });
      await expect(i18n.changeLanguage(lang)).rejects.toThrow(`no ${lang}.json`);
      expect(loader).toHaveBeenCalledWith(lang);
      expect(i18n.lang).toBe("en");
      expect(Object.keys(i18n.allBundles)).toEqual(["en"]);
    }
  );
});

describe("<Trans> of Vue", () => {
  it.each(["constructor", "toString", "valueOf"])("<%s> without a slot is text", async (tag) => {
    const i18n = await create({ loader: async () => ({ a: `<${tag}>x</${tag}>` }) });
    const element = document.createElement("div");
    const app = createApp({ render: () => h(VueTrans, { keypath: "a" as never }) });
    app.use(createVueI18n(i18n)).mount(element);
    expect(element.textContent).toBe("x");
    app.unmount();
  });
});

describe("onMissing", () => {
  it("remembers a limited number of keys", async () => {
    const onMissing = vi.fn();
    const i18n = await create({ onMissing, warnOnMissing: false });
    i18n.t("first");
    i18n.t("first");
    expect(onMissing).toHaveBeenCalledTimes(1);
    for (let key = 0; key < 1000; key++) i18n.t(`nope${key}`);
    // Forgotten, so it is reported again
    i18n.t("first");
    expect(onMissing).toHaveBeenCalledTimes(1002);
  });
});
