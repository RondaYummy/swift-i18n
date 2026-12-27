import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp, defineComponent, h, nextTick, type App } from "vue";
import { SwiftI18n } from "../i18n.js";
import { createSwiftI18n, createVueI18n, useI18n } from "./vue-plugin.js";

// Real Vue, no mocks: these tests check what the user sees in the DOM.
const messages: Record<string, any> = {
  en: { hi: "Hello", items_one: "{count} item", items_other: "{count} items" },
  uk: { hi: "Привіт", items_one: "{count} річ", items_many: "{count} речей" },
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
});
