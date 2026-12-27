import { memo, StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSwiftI18n, useI18n } from "./react-plugin.js";

// Real React, no mocks: these tests check what the user sees in the DOM.
const messages: Record<string, any> = {
  en: { hi: "Hello", items_one: "{count} item", items_other: "{count} items" },
  uk: { hi: "Привіт", items_one: "{count} річ", items_many: "{count} речей" },
};

describe("React plugin in a real app", () => {
  let root: Root;
  let el: HTMLElement;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    localStorage.clear();
    document.cookie = "swift_i18n_lang=en; path=/";
    el = document.createElement("div");
    root = createRoot(el);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  it("re-renders memoized components when the language changes", async () => {
    let change!: (lang: string) => Promise<void>;
    const Text = memo(function Text() {
      const { t, plural, changeLanguage } = useI18n();
      change = changeLanguage;
      return <p>{`${t("hi")}, ${plural("items", 5)}`}</p>;
    });
    const Provider = await createSwiftI18n({
      defaultLang: "en",
      supportedLangs: ["en", "uk"],
      loader: async (lang) => messages[lang],
    });

    act(() =>
      root.render(
        <StrictMode>
          <Provider>
            <Text />
          </Provider>
        </StrictMode>
      )
    );
    expect(el.textContent).toBe("Hello, 5 items");

    await act(() => change("uk"));
    expect(el.textContent).toBe("Привіт, 5 речей");
  });

  it("throws outside the provider", () => {
    const Text = () => <p>{useI18n().t("hi")}</p>;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => act(() => root.render(<Text />))).toThrow(
      "useI18n must be used inside I18nProvider"
    );
    vi.restoreAllMocks();
  });
});
