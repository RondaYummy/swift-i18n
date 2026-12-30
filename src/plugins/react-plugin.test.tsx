import * as React from "react";
import { memo, StrictMode, useEffect, type ReactNode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import * as TestUtils from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SwiftI18n } from "../i18n.js";
import {
  createReactI18n,
  createSwiftI18n,
  Trans,
  useCalendar,
  useI18n,
  type I18nApi,
} from "./react-plugin.js";

// React before 18.3 has `act` only in the test utilities
const act: typeof React.act = (React as any).act ?? TestUtils.act;
// Real React, no mocks: these tests check what the user sees in the DOM.
const messages: Record<string, any> = {
  en: {
    hi: "Hello",
    items_one: "{count} item",
    items_other: "{count} items",
    terms: "Read <link>the <b>terms</b></link>, {name}<br/>",
    cart_one: "<b>{count}</b> item",
    cart_other: "<b>{count}</b> items",
  },
  uk: { hi: "Привіт", items_one: "{count} річ", items_many: "{count} речей" },
};
const options = {
  defaultLang: "en",
  supportedLangs: ["en", "uk"],
  loader: async (lang: string) => messages[lang],
};

describe("React plugin", () => {
  let root: Root;
  let el: HTMLElement;
  let api: I18nApi;

  /** Exposes the hook result to the test. */
  function Capture() {
    const current = useI18n();
    useEffect(() => {
      api = current;
    });
    return null;
  }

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
    vi.restoreAllMocks();
  });

  async function render(children: ReactNode) {
    const Provider = await createSwiftI18n(options);
    act(() =>
      root.render(
        <StrictMode>
          <Provider>
            {children}
            <Capture />
          </Provider>
        </StrictMode>
      )
    );
  }

  it("changes the language without remembering it", async () => {
    const Provider = await createSwiftI18n(options);
    await render(
      <Provider>
        <Capture />
      </Provider>
    );
    await act(() => api.changeLanguage("uk", { persist: false }));
    expect(api.t("hi")).toBe("Привіт");
    expect(document.cookie).toContain("swift_i18n_lang=en");
    expect(localStorage.getItem("swift_i18n_lang")).toBe("en");
  });

  it("re-renders memoized components when the language changes", async () => {
    const Text = memo(function Text() {
      const { t, plural, lang, n } = useI18n();
      return <p>{`${lang}: ${t("hi")}, ${plural("items", 5)}, ${n(1.5)}`}</p>;
    });
    await render(<Text />);
    expect(el.textContent).toBe("en: Hello, 5 items, 1.5");

    await act(() => api.changeLanguage("uk"));
    expect(el.textContent).toBe("uk: Привіт, 5 речей, 1,5");
  });

  it("keeps the functions stable until the language changes", async () => {
    const effect = vi.fn();
    function Text({ value }: { value: number }) {
      const { t } = useI18n();
      useEffect(() => effect(t("hi")), [t]);
      return <p>{value}</p>;
    }
    const Provider = await createSwiftI18n(options);
    for (const value of [1, 2, 3]) {
      act(() =>
        root.render(
          <Provider>
            <Text value={value} />
            <Capture />
          </Provider>
        )
      );
    }
    expect(effect.mock.calls).toEqual([["Hello"]]);

    await act(() => api.changeLanguage("uk"));
    expect(effect.mock.calls).toEqual([["Hello"], ["Привіт"]]);
  });

  it("updates calendar functions with the language and keeps them stable", async () => {
    const seen = new Set<unknown>();
    const Text = () => {
      const calendar = useCalendar();
      seen.add(calendar.relative);
      return <p>{calendar.months()[0]}</p>;
    };
    const Provider = await createSwiftI18n(options);
    const show = () =>
      act(() =>
        root.render(
          <Provider>
            <Text />
            <Capture />
          </Provider>
        )
      );
    show();
    show();
    expect([el.textContent, seen.size]).toEqual(["January", 1]);
    await act(() => api.changeLanguage("uk"));
    expect([el.textContent, seen.size]).toEqual(["січень", 2]);
  });

  it("shows messages that arrive after the first render", async () => {
    const i18n = new SwiftI18n({ ...options, warnOnMissing: false });
    const Provider = createReactI18n(i18n);
    const Text = () => <p>{useI18n().t("hi")}</p>;
    act(() =>
      root.render(
        <Provider>
          <Text />
        </Provider>
      )
    );
    expect(el.textContent).toBe("hi");
    await act(() => i18n.init());
    expect(el.textContent).toBe("Hello");
  });

  it("removes its listeners on unmount", () => {
    const i18n = new SwiftI18n(options);
    const Provider = createReactI18n(i18n);
    const on = vi.spyOn(i18n, "on");
    const off = vi.spyOn(i18n, "off");
    act(() => root.render(<Provider />));
    expect(on).toHaveBeenCalled();
    act(() => root.render(null));
    expect(off.mock.calls).toEqual(on.mock.calls);
  });

  it("throws outside the provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => act(() => root.render(<Capture />))).toThrow(
      "useI18n must be used inside I18nProvider"
    );
  });

  it("renders tags of a message as components", async () => {
    await render(
      <Trans
        keypath="terms"
        vars={{ name: "<b>Al</b>" }}
        components={{
          link: <a href="/terms" />,
          b: (children) => <strong>{children}</strong>,
          br: <br />,
        }}
      />
    );
    expect(el.innerHTML).toBe(
      'Read <a href="/terms">the <strong>terms</strong></a>, &lt;b&gt;Al&lt;/b&gt;<br>'
    );
  });

  it("supports plural forms and tags without a component", async () => {
    await render(<Trans keypath="cart" count={5} />);
    expect(el.innerHTML).toBe("5 items");
  });

  it("hydrates server markup without differences", async () => {
    const server = new SwiftI18n({ ...options, lang: "uk" });
    await server.init();
    const Text = () => <p>{useI18n().t("hi")}</p>;
    const page = (Provider: ReturnType<typeof createReactI18n>) => (
      <Provider>
        <Text />
      </Provider>
    );
    const container = document.createElement("div");
    container.innerHTML = renderToString(page(createReactI18n(server)));
    expect(container.textContent).toBe("Привіт");

    // The cookie says "en", but the browser must continue with the language of the page
    const client = new SwiftI18n({ ...options, initialState: server.getState() });
    const onRecoverableError = vi.fn();
    const error = vi.spyOn(console, "error");
    let hydrated!: Root;
    act(() => {
      hydrated = hydrateRoot(container, page(createReactI18n(client)), { onRecoverableError });
    });
    expect(container.textContent).toBe("Привіт");
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    act(() => hydrated.unmount());
  });
});
