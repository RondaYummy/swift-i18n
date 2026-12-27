import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, createSSRApp, h, nextTick } from "vue";
import { setupQuasarI18n, type QuasarI18nOptions } from "./quasar.js";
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
