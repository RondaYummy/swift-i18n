import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, createSSRApp, defineComponent, h, nextTick, type App } from "vue";
import { renderToString } from "vue/server-renderer";
import { SwiftI18n } from "../i18n.js";
import { createSwiftI18n, createVueI18n, Trans, useCalendar, useI18n } from "./vue-plugin.js";

// Real Vue, no mocks: these tests check what the user sees in the DOM.
const messages: Record<string, any> = {
  en: {
    hi: "Hello",
    items_one: "{count} item",
    items_other: "{count} items",
    terms: "Read <link>the <b>terms</b></link>, {name}",
  },
  uk: {
    hi: "Привіт",
    items_one: "{count} річ",
    items_many: "{count} речей",
    terms: "Читайте <link>умови</link>, {name}",
  },
};
const options = {
  defaultLang: "en",
  supportedLangs: ["en", "uk"],
  loader: async (lang: string) => messages[lang],
};

describe("Vue plugin in a real app", () => {
  let app: App | undefined;
  let el: HTMLElement;

  beforeEach(() => {
    localStorage.clear();
    document.cookie = "swift_i18n_lang=en; path=/";
    el = document.createElement("div");
  });
  afterEach(() => app?.unmount());

  it("re-renders t() and plural() when the language changes", async () => {
    let change!: (lang: string) => Promise<void>;
    app = createApp(
      defineComponent(() => {
        const { t, plural, changeLanguage } = useI18n();
        change = changeLanguage;
        return () => h("p", `${t("hi")}, ${plural("items", 5)}`);
      })
    );
    app.use(await createSwiftI18n(options)).mount(el);
    expect(el.textContent).toBe("Hello, 5 items");

    await change("uk");
    await nextTick();
    expect(el.textContent).toBe("Привіт, 5 речей");
  });

  it("changes the language without remembering it", async () => {
    let api!: ReturnType<typeof useI18n>;
    app = createApp(() => h("p", (api = useI18n()).t("hi")));
    app.use(await createSwiftI18n(options)).mount(el);
    await api.changeLanguage("uk", { persist: false });
    await nextTick();
    expect(el.textContent).toBe("Привіт");
    expect(document.cookie).toContain("swift_i18n_lang=en");
    expect(localStorage.getItem("swift_i18n_lang")).toBe("en");
  });

  it("re-renders $t and $plural when the language changes", async () => {
    app = createApp({
      render(this: any) {
        return h("p", `${this.$t("hi")}, ${this.$plural("items", 5)}`);
      },
    });
    app.use(await createSwiftI18n(options)).mount(el);
    expect(el.textContent).toBe("Hello, 5 items");

    await app.config.globalProperties.$changeLanguage("uk");
    await nextTick();
    expect(el.textContent).toBe("Привіт, 5 речей");
  });

  it("re-renders when messages arrive after mounting", async () => {
    const i18n = new SwiftI18n({ ...options, warnOnMissing: false });
    app = createApp(() => h("p", useI18n().t("hi")));
    app.use(createVueI18n(i18n)).mount(el);
    expect(el.textContent).toBe("hi");

    await i18n.init();
    await nextTick();
    expect(el.textContent).toBe("Hello");
  });

  it("updates formatted values and namespaces", async () => {
    const i18n = new SwiftI18n({
      ...options,
      warnOnMissing: false,
      namespaceLoader: async (lang, name) => ({ title: `${name} ${lang}` }),
    });
    await i18n.init();
    let api!: ReturnType<typeof useI18n>;
    app = createApp(
      defineComponent(() => {
        api = useI18n();
        return () => h("p", `${api.n(1.5)} ${api.t("shop.title")}`);
      })
    );
    app.use(createVueI18n(i18n)).mount(el);
    expect(el.textContent).toBe("1.5 shop.title");

    await api.loadNamespace("shop");
    await nextTick();
    expect(el.textContent).toBe("1.5 shop en");

    await i18n.changeLanguage("uk");
    await nextTick();
    expect(el.textContent).toBe("1,5 shop uk");
  });

  it("updates calendar functions with the language and the time zone", async () => {
    const plugin = await createSwiftI18n({ ...options, timeZone: "UTC" });
    const now = "2026-12-27T12:00:00Z";
    app = createApp(() => {
      const { relative, weekdays } = useCalendar();
      const day = relative("2026-12-27T23:00:00Z", { now, unit: "day" });
      return h("p", `${weekdays("short")[0].name} ${day}`);
    });
    app.use(plugin).mount(el);
    expect(el.textContent).toBe("Sun today");
    plugin.i18n.setDefaults({ timeZone: "Europe/Kyiv" });
    await nextTick();
    expect(el.textContent).toBe("Sun tomorrow");
    await plugin.i18n.changeLanguage("uk");
    await nextTick();
    expect(el.textContent).toBe("пн завтра");
  });

  it("renders tags of a message as slots", async () => {
    const plugin = await createSwiftI18n(options);
    app = createApp(() =>
      h(
        Trans,
        { keypath: "terms", vars: { name: "<b>Al</b>" } },
        { link: ({ content }: any) => h("a", { href: "/terms" }, h(content)) }
      )
    );
    app.use(plugin).mount(el);
    const html = () => el.innerHTML.replace(/<!--.*?-->/g, "");
    expect(html()).toBe('Read <a href="/terms">the terms</a>, &lt;b&gt;Al&lt;/b&gt;');

    await plugin.i18n.changeLanguage("uk");
    await nextTick();
    expect(html()).toBe('Читайте <a href="/terms">умови</a>, &lt;b&gt;Al&lt;/b&gt;');
  });

  it("hydrates server markup without differences", async () => {
    const create = (i18n: SwiftI18n) =>
      createSSRApp(() => h("p", useI18n().t("hi"))).use(createVueI18n(i18n));
    const server = new SwiftI18n({ ...options, lang: "uk" });
    await server.init();
    el.innerHTML = await renderToString(create(server));
    expect(el.textContent).toBe("Привіт");

    // The cookie says "en", but the browser must continue with the language of the page
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    app = create(new SwiftI18n({ ...options, initialState: server.getState() }));
    app.mount(el);
    expect(el.textContent).toBe("Привіт");
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
