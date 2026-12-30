import { expect, it, vi } from "vitest";
import { SwiftI18n } from "./i18n.js";

// What the Vite plugin puts in place of the file, see `features` in vite.ts
vi.mock("./flags.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flags.js")>()),
  HTML: false,
  TRANS: false,
  ERRORS: false,
  WARNINGS: false,
}));

it("works without the parts that are turned off, and fails when they are used", async () => {
  const warn = vi.spyOn(console, "warn");
  const onMissing = vi.fn();
  const messages: Record<string, any> = {
    en: { hi: "Hi {name}", loop: "@:loop", only: "Only" },
    uk: { hi: "Привіт, {name}" },
  };
  const i18n = new SwiftI18n({
    defaultLang: "en",
    lang: "uk",
    fallbackLang: "en",
    supportedLangs: ["en", "uk"],
    loader: async (lang) => messages[lang],
    onMissing,
    messageCompiler: () => {
      throw new Error("bad syntax");
    },
  });
  await i18n.init();
  await i18n.changeLanguage("zz");
  const name = "<b>";
  expect([
    i18n.t("hi", { name }),
    i18n.t("only"),
    i18n.t("loop"),
    i18n.t("nope"),
    i18n.plural("nope", 1),
    i18n.n(5, "nope"),
  ]).toEqual(["Привіт, <b>", "Only", "loop", "nope", "nope", "5"]);
  expect(warn).not.toHaveBeenCalled();
  expect(onMissing).toHaveBeenCalledWith({ key: "only", lang: "uk", usedLang: "en" });

  expect(() => i18n.t("hi", { name }, { escapeParameter: true })).toThrow('"html" is turned off');
  expect(() => i18n.rich("hi")).toThrow('"trans" is turned off');
  expect(() => i18n.tError(new Error())).toThrow('"tError" is turned off');
});

it("starts with the default language without a warning", async () => {
  const warn = vi.spyOn(console, "warn");
  vi.spyOn(navigator, "language", "get").mockReturnValue("fr-FR");
  const i18n = new SwiftI18n({
    defaultLang: "en",
    loader: async (lang) => {
      if (lang !== "en") throw new Error("no file");
      return { hi: "Hi" };
    },
    fallbackLang: "uk",
  });
  await i18n.init();
  expect(i18n.lang).toBe("en");
  expect(warn).not.toHaveBeenCalled();
});
