// @vitest-environment node
import { renderToString as renderReact } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString as renderVue } from "vue/server-renderer";
import { SwiftI18n } from "./i18n.js";
import * as react from "./plugins/react-plugin.js";
import * as vue from "./plugins/vue-plugin.js";
import { getCookie, setCookie } from "./storages/cookie.js";

const messages: Record<string, any> = { en: { hi: "Hello" }, uk: { hi: "Привіт" } };
const loader = async (lang: string) => messages[lang];

describe("server-side rendering", () => {
  it("ignores cookies when there is no document", () => {
    expect(getCookie("lang")).toBeNull();
    expect(() => setCookie("lang", "uk", 1)).not.toThrow();
  });

  it("runs without browser globals", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof location).toBe("undefined");
  });

  it.each([undefined, ["en", "uk"]])(
    "uses defaultLang, not the server's locale (supportedLangs: %s)",
    async (supportedLangs) => {
      vi.stubGlobal("navigator", { language: "en-US" });
      const i18n = new SwiftI18n({ defaultLang: "uk", supportedLangs, loader });
      await i18n.init();
      expect(i18n.t("hi")).toBe("Привіт");
      await i18n.changeLanguage("en");
      expect(i18n.t("hi")).toBe("Hello");
      vi.unstubAllGlobals();
    }
  );

  it("renders a Vue app", async () => {
    const app = createSSRApp(() => h("p", vue.useI18n().t("hi")));
    app.use(await vue.createSwiftI18n({ defaultLang: "uk", loader }));
    expect(await renderVue(app)).toBe("<p>Привіт</p>");
  });

  it("renders a React app", async () => {
    const Provider = await react.createSwiftI18n({ defaultLang: "uk", loader });
    const Text = () => <p>{react.useI18n().t("hi")}</p>;
    expect(
      renderReact(
        <Provider>
          <Text />
        </Provider>
      )
    ).toBe("<p>Привіт</p>");
  });
});
