import { vi, describe, it, expect, beforeEach } from "vitest";
import { detectLanguage, resolveInitialLang, saveLang, setPageLang } from "./language.js";
import { LANG_KEY } from "./constants/index.js";
import { getCookie, setCookie } from "./storages/cookie.js";
import { lsGetLanguage, lsSetLang } from "./storages/local-storage.js";

vi.mock("./storages/cookie", () => ({
  getCookie: vi.fn(),
  setCookie: vi.fn(),
}));

vi.mock("./storages/local-storage", () => ({
  lsGetLanguage: vi.fn(),
  lsSetLang: vi.fn(),
}));

/** By default `language` is the first of `languages`, like in browsers. */
function setBrowser(languages: string[] | undefined, language = languages?.[0]) {
  Object.defineProperty(navigator, "languages", { value: languages, configurable: true });
  Object.defineProperty(navigator, "language", { value: language, configurable: true });
}

describe("detectLanguage", () => {
  const supportedLangs = ["en", "uk", "de"];

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should return the language from the cookie if it exists", () => {
    vi.mocked(getCookie).mockReturnValue("de");
    const result = detectLanguage(supportedLangs);
    expect(result).toBe("de");
    expect(getCookie).toHaveBeenCalledWith(LANG_KEY);
  });

  it("should return the language from local storage if it exists and is supported", () => {
    vi.mocked(getCookie).mockReturnValue(null);
    vi.mocked(lsGetLanguage).mockReturnValue("uk");
    const result = detectLanguage(supportedLangs);
    expect(result).toBe("uk");
    expect(lsGetLanguage).toHaveBeenCalled();
  });

  it("should return the browser language if it is supported and no cookie or local storage language is found", () => {
    vi.mocked(getCookie).mockReturnValue(null);
    vi.mocked(lsGetLanguage).mockReturnValue(null);
    setBrowser(["en-US"]);
    const result = detectLanguage(supportedLangs);
    expect(result).toBe("en");
  });

  it("should return the fallback language if no other language is detected", () => {
    vi.mocked(getCookie).mockReturnValue(null);
    vi.mocked(lsGetLanguage).mockReturnValue(null);
    setBrowser(["fr-FR"]);
    const result = detectLanguage(supportedLangs, "en");
    expect(result).toBe("en");
  });

  it("should return the default fallback language if none is provided and no other language is detected", () => {
    vi.mocked(getCookie).mockReturnValue(null);
    vi.mocked(lsGetLanguage).mockReturnValue(null);
    setBrowser(["fr-FR"]);
    const result = detectLanguage(supportedLangs);
    expect(result).toBe("en");
  });

  it("should go through all languages of the browser", () => {
    vi.mocked(getCookie).mockReturnValue(null);
    vi.mocked(lsGetLanguage).mockReturnValue(null);
    setBrowser(["de", "pl"]);
    expect(detectLanguage(["en", "pl"])).toBe("pl");
    setBrowser(["pl", "de"]);
    expect(detectLanguage(["de", "pl"])).toBe("pl");
  });

  it.each([[undefined], [[]]])("should use navigator.language if languages are %o", (languages) => {
    vi.mocked(getCookie).mockReturnValue(null);
    vi.mocked(lsGetLanguage).mockReturnValue(null);
    setBrowser(languages, "pl-PL");
    expect(detectLanguage(["en", "pl"])).toBe("pl");
  });
});

describe("resolveInitialLang", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should return the language from local storage if it exists", () => {
    vi.mocked(lsGetLanguage).mockReturnValue("uk");
    const result = resolveInitialLang("en");
    expect(result).toBe("uk");
  });

  it("should return the browser language if no local storage language is found", () => {
    vi.mocked(lsGetLanguage).mockReturnValue(null);
    Object.defineProperty(navigator, "language", { value: "de-DE", configurable: true });
    const result = resolveInitialLang("en");
    expect(result).toBe("de");
  });

  it("should return the default language if no local storage or browser language is found", () => {
    vi.mocked(lsGetLanguage).mockReturnValue(null);
    Object.defineProperty(navigator, "language", { value: undefined, configurable: true });
    const result = resolveInitialLang("en");
    expect(result).toBe("en");
  });

  it("should return the default language if an error occurs while accessing navigator.language", () => {
    vi.mocked(lsGetLanguage).mockReturnValue(null);
    Object.defineProperty(navigator, "language", {
      get: () => {
        throw new Error("Some error");
      },
    });
    const result = resolveInitialLang("en");
    expect(result).toBe("en");
  });
});

describe("saveLang and setPageLang", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.documentElement.lang = "";
  });

  it("should save the language to local storage and the cookie only", () => {
    saveLang("uk");
    expect(lsSetLang).toHaveBeenCalledWith("uk", LANG_KEY);
    expect(setCookie).toHaveBeenCalledWith(LANG_KEY, "uk", 30);
    expect(document.documentElement.lang).toBe("");
  });

  it("should set the language of the page without saving it", () => {
    vi.mocked(setCookie).mockClear();
    vi.mocked(lsSetLang).mockClear();
    setPageLang("zh_CN");
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(lsSetLang).not.toHaveBeenCalled();
    expect(setCookie).not.toHaveBeenCalled();
  });
});
