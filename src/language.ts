import { LANG_KEY } from "./constants/index.js";
import { matchLanguage, toIntlLocale } from "./locale.js";
import { getCookie, setCookie } from "./storages/cookie.js";
import { lsGetLanguage, lsSetLang } from "./storages/local-storage.js";

// Node.js also defines `navigator`, so only `document` tells a browser from a server.
const isServer = () => typeof document === "undefined";

export function detectLanguage(
  supported: string[],
  fallback = "en",
  aliases?: Record<string, string>
): string {
  if (isServer()) return fallback;

  // Cookie
  const cookieLang = getCookie(LANG_KEY);
  if (cookieLang && supported.includes(cookieLang)) return cookieLang;

  // Local Storage
  const storedLang = lsGetLanguage();
  if (storedLang && supported.includes(storedLang)) {
    return storedLang;
  }

  // Browser
  const { languages, language } = navigator;
  const preferred = languages?.length ? languages : [language ?? ""];
  return matchLanguage(preferred, supported, aliases) ?? fallback;
}

export function resolveInitialLang(defaultLang: string): string {
  if (isServer()) return defaultLang;

  try {
    const storedLang = lsGetLanguage();
    if (storedLang) {
      return storedLang;
    }

    const browserLang = navigator.language.split("-")[0];
    return browserLang || defaultLang;
  } catch {
    return defaultLang;
  }
}

/** Remembers the language for the next visit. */
export function saveLang(lang: string) {
  if (isServer()) return;

  lsSetLang(lang);
  setCookie(LANG_KEY, lang, 30);
}

/** Tells browsers and screen readers the language of the page. */
export function setPageLang(lang: string) {
  if (!isServer()) document.documentElement.lang = toIntlLocale(lang);
}
