import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, createSSRApp, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { setupQuasarI18n, type QuasarBootContext, type QuasarI18nOptions } from "./quasar.js";
import { useI18n } from "./vue-plugin.js";

// The same flow with real Quasar is in examples/quasar
const messages: Record<string, any> = {
  en: { hi: "Hello </script>" },
  uk: { hi: "Привіт" },
  pl: { hi: "Cześć" },
};
const packs: Record<string, any> = { en: { isoName: "en-US" }, uk: { isoName: "uk" } };
const loader = vi.fn(async (lang: string) => messages[lang]);
const options: QuasarI18nOptions = {
  defaultLang: "en",
  supportedLangs: ["en", "uk", "pl"],
  loader,
  quasarLangs: {
    en: async () => ({ default: packs.en }),
    uk: async () => ({ default: packs.uk }),
  },
};

function createContext(ssrContext?: any) {
  const app = (ssrContext ? createSSRApp : createApp)(() => h("p", useI18n().t("hi")));
  const setLang = vi.fn();
  app.config.globalProperties.$q = { lang: { set: setLang } } as any;
  return { app, ssrContext, setLang };
}

function createRequest(req: any) {
  const callbacks: (() => void)[] = [];
  const ssrContext = {
    req,
    onRendered: (callback: () => void) => callbacks.push(callback),
    _meta: { headTags: "<title>x</title>", htmlAttrs: "dir=ltr lang=en-US" } as any,
  };
  return { ssrContext, finish: () => callbacks.forEach((callback) => callback()) };
}

beforeEach(() => {
  loader.mockClear();
  document.head.innerHTML = "";
  localStorage.clear();
  document.cookie = "swift_i18n_lang=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("on the server", () => {
  it.each([
    ["Express", { headers: { "accept-language": "uk-UA,uk" } }, "uk"],
    ["the cookie", { headers: { cookie: "swift_i18n_lang=uk", "accept-language": "en" } }, "uk"],
    ["Hono", { raw: { headers: new Headers({ "Accept-Language": "uk" }) } }, "uk"],
    ["a static page", undefined, "en"],
  ])("chooses the language: %s", async (_, req, lang) => {
    const { ssrContext, finish } = createRequest(req);
    const context = createContext(ssrContext);
    const i18n = await setupQuasarI18n(context, options);
    expect(i18n.lang).toBe(lang);
    expect(context.setLang).toHaveBeenCalledWith(packs[lang]);
    finish();
    expect(ssrContext._meta.htmlAttrs).toBe(`dir=ltr lang="${lang}"`);
  });

  it("passes the state to the browser", async () => {
    const { ssrContext, finish } = createRequest({ headers: {} });
    const server = await setupQuasarI18n(createContext(ssrContext), {
      ...options,
      timeZone: "Europe/Kyiv",
    });
    delete ssrContext._meta.htmlAttrs;
    finish();
    expect(ssrContext._meta.htmlAttrs).toBe('lang="en"');
    document.head.innerHTML = ssrContext._meta.headTags;
    loader.mockClear();

    // The browser prefers another language, but continues with the one of the page
    document.cookie = "swift_i18n_lang=uk; path=/";
    const { app, setLang } = createContext();
    const client = await setupQuasarI18n({ app, ssrContext: null }, options);
    expect(client.getState()).toEqual(server.getState());
    expect(client.t("hi")).toBe("Hello </script>");
    expect(loader).not.toHaveBeenCalled();
    expect(setLang).toHaveBeenCalledWith(packs.en);
    expect(document.head.querySelector("script")).toBeNull();
  });
});

describe("options of the page and of the storage", () => {
  const request = {
    headers: { cookie: "app.lang=uk; swift_i18n_lang=pl", "accept-language": "en" },
  };

  it.each([
    ["another name of the cookie", "app.lang", "uk"],
    ["no storage", false, "en"],
    ["a storage of the application", { get: () => "uk", set: () => {} }, "en"],
  ] as const)("%s", async (_, storage, lang) => {
    const { ssrContext } = createRequest(request);
    const i18n = await setupQuasarI18n(createContext(ssrContext), { ...options, storage });
    expect(i18n.lang).toBe(lang);
  });

  it("adds the direction and leaves the language of the page if asked", async () => {
    const { ssrContext, finish } = createRequest({ headers: {} });
    ssrContext._meta.htmlAttrs = "lang=en-US dir=rtl";
    await setupQuasarI18n(createContext(ssrContext), {
      ...options,
      htmlDir: true,
      htmlLang: false,
    });
    finish();
    expect(ssrContext._meta.htmlAttrs).toBe('lang=en-US dir="ltr"');
  });
});

describe("the language from the address", () => {
  const fromAddress = vi.fn(
    ({ ssrContext }: QuasarBootContext) =>
      /^(?:\w+:\/\/[^/]+)?\/([^/?#]+)/.exec(ssrContext ? ssrContext.req.url : location.href)?.[1]
  );
  const withAddress = { ...options, lang: fromAddress };
  const express = (url: string, headers = {}) => ({ url, headers });
  const hono = (url: string, headers = {}) => ({
    url: `http://x.test${url}`,
    raw: { headers: new Headers(headers) },
  });
  const preferUk = { cookie: "swift_i18n_lang=uk", "accept-language": "uk" };

  afterEach(() => history.replaceState(null, "", "/"));

  it.each([
    ["Express", express],
    ["Hono", hono],
  ])("is preferred to the cookie and the header on the server: %s", async (_, request) => {
    const open = async (url: string) => {
      const { ssrContext } = createRequest(request(url, preferUk));
      return (await setupQuasarI18n(createContext(ssrContext), withAddress)).lang;
    };
    expect(await open("/pl/about?x=1")).toBe("pl");
    expect(await open("/en")).toBe("en");
    // Not a language, or one that is not supported
    expect(await open("/about")).toBe("uk");
    expect(await open("/de/about")).toBe("uk");
    expect(await open("/")).toBe("uk");
  });

  it("does not mix simultaneous requests", async () => {
    const slowly = async (lang: string) => {
      await new Promise((done) => setTimeout(done, lang === "en" ? 20 : 5));
      return messages[lang];
    };
    const open = async (url: string) => {
      const { ssrContext, finish } = createRequest(express(url, preferUk));
      const i18n = await setupQuasarI18n(createContext(ssrContext), {
        ...withAddress,
        loader: slowly,
        intlLocales: { en: "en-GB" },
      });
      await new Promise((done) => setTimeout(done, 10));
      finish();
      return [i18n.t("hi"), i18n.d("2026-12-31"), ssrContext._meta.htmlAttrs];
    };
    expect(await Promise.all([open("/en"), open("/pl"), open("/")])).toEqual([
      ["Hello </script>", "31/12/2026", 'dir=ltr lang="en"'],
      ["Cześć", "31.12.2026", 'dir=ltr lang="pl"'],
      ["Привіт", "31.12.2026", 'dir=ltr lang="uk"'],
    ]);
  });

  it("continues with the state of the page in the browser", async () => {
    const { ssrContext, finish } = createRequest(express("/pl", preferUk));
    const { app: serverApp } = createContext(ssrContext);
    await setupQuasarI18n({ app: serverApp, ssrContext }, withAddress);
    const html = await renderToString(serverApp);
    finish();
    document.head.innerHTML = ssrContext._meta.headTags;
    document.cookie = "swift_i18n_lang=uk; path=/";
    history.replaceState(null, "", "/pl");
    loader.mockClear();

    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    const app = createSSRApp(() => h("p", useI18n().t("hi")));
    const i18n = await setupQuasarI18n({ app }, withAddress);
    const el = document.createElement("div");
    el.innerHTML = html;
    app.mount(el);
    expect(i18n.lang).toBe("pl");
    expect(el.innerHTML).toBe("<p>Cześć</p>");
    expect(loader).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("works without the state of the page", async () => {
    const open = async (url: string, extra?: Partial<QuasarI18nOptions>) => {
      document.cookie = "swift_i18n_lang=uk; path=/";
      history.replaceState(null, "", url);
      return (await setupQuasarI18n(createContext(), { ...withAddress, ...extra })).lang;
    };
    expect(await open("/pl/about")).toBe("pl");
    expect(await open("/de")).toBe("uk");
    expect(await open("/")).toBe("uk");
    expect(await open("/", { lang: "pl" })).toBe("pl");
    expect(await open("/", { lang: "de" })).toBe("uk");
  });

  it("is not remembered with persist: choice", async () => {
    history.replaceState(null, "", "/pl");
    const context = createContext();
    const i18n = await setupQuasarI18n(context, { ...withAddress, persist: "choice" });
    expect(document.cookie).not.toContain("swift_i18n_lang");
    expect(localStorage.length).toBe(0);
    expect(document.documentElement.lang).toBe("pl");
    const { $changeLanguage } = context.app.config.globalProperties;
    await $changeLanguage("uk", { persist: false });
    expect([i18n.lang, localStorage.length]).toEqual(["uk", 0]);
    await $changeLanguage("en");
    expect(document.cookie).toContain("swift_i18n_lang=en");
  });

  it("uses aliases when the address has no language", async () => {
    const { ssrContext } = createRequest(express("/", { "accept-language": "ru,en" }));
    const languageAliases = { ru: "uk" };
    const i18n = await setupQuasarI18n(createContext(ssrContext), {
      ...withAddress,
      languageAliases,
    });
    expect(i18n.lang).toBe("uk");
  });
});

describe("in the browser", () => {
  it("switches the language together with Quasar", async () => {
    document.cookie = "swift_i18n_lang=en; path=/";
    const { app, setLang } = createContext();
    const i18n = await setupQuasarI18n({ app }, options);
    const el = document.createElement("div");
    app.mount(el);
    await i18n.changeLanguage("uk");
    await vi.waitFor(() => expect(setLang).toHaveBeenLastCalledWith(packs.uk));
    expect(el.textContent).toBe("Привіт");

    setLang.mockClear();
    await i18n.changeLanguage("pl"); // has no pack
    await nextTick();
    expect(el.textContent).toBe("Cześć");
    expect(setLang).not.toHaveBeenCalled();
  });

  it("ignores a pack that arrives too late", async () => {
    let finish!: () => void;
    const slow = new Promise<any>((resolve) => (finish = () => resolve({ default: packs.uk })));
    const { app, setLang } = createContext();
    const quasarLangs = { ...options.quasarLangs, uk: () => slow };
    const i18n = await setupQuasarI18n({ app }, { ...options, quasarLangs });
    await i18n.changeLanguage("uk");
    await i18n.changeLanguage("en");
    finish();
    await slow;
    await nextTick();
    expect(setLang).toHaveBeenLastCalledWith(packs.en);
  });

  it("works without packs", async () => {
    const { app } = createContext();
    const i18n = await setupQuasarI18n({ app }, { ...options, quasarLangs: undefined });
    expect(i18n.t("hi")).toBe("Hello </script>");
  });
});
