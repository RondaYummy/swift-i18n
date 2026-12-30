import { LANG_KEY } from "./constants/index.js";
import { getDirection, matchLanguage, toIntlLocale } from "./locale.js";
import { getCookie, setCookie } from "./storages/cookie.js";
import { lsGetLanguage, lsSetLang } from "./storages/local-storage.js";
import type { Options } from "./types/index.js";

// Node.js also defines `navigator`, so only `document` tells a browser from a server.
const isServer = () => typeof document === "undefined";

/** Where the chosen language is kept, by the `storage` option. */
export function createStorage(option: Options["storage"] = LANG_KEY) {
  if (typeof option === "string") {
    return {
      /** The cookie first, then `localStorage`. */
      read: (): (string | null)[] => [getCookie(option), lsGetLanguage(option)],
      save: (lang: string) => {
        lsSetLang(lang, option);
        setCookie(option, lang, 30);
      },
    };
  }
  return {
    // A broken storage of the application must not stop it
    read: (): (string | null | undefined)[] => {
      try {
        return option ? [option.get()] : [];
      } catch (err) {
        console.error(err);
        return [];
      }
    },
    save: (lang: string) => {
      try {
        if (option) option.set(lang);
      } catch (err) {
        console.error(err);
      }
    },
  };
}

export function detectLanguage(
  supported: string[],
  fallback = "en",
  aliases?: Record<string, string>,
  storage = createStorage()
): string {
  if (isServer()) return fallback;

  const saved = storage.read().find((lang) => lang && supported.includes(lang));
  if (saved) return saved;

  // Browser
  const { languages, language } = navigator;
  const preferred = languages?.length ? languages : [language ?? ""];
  return matchLanguage(preferred, supported, aliases) ?? fallback;
}

export function resolveInitialLang(defaultLang: string, storage = createStorage()): string {
  if (isServer()) return defaultLang;

  try {
    const saved = storage.read();
    const storedLang = saved[saved.length - 1];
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
export function saveLang(lang: string, storage = createStorage()) {
  if (!isServer()) storage.save(lang);
}

/** Tells browsers and screen readers the language of the page, and the direction if asked. */
export function setPageLang(lang: string, setLang = true, setDir = false) {
  if (isServer()) return;
  if (setLang) document.documentElement.lang = toIntlLocale(lang);
  if (setDir) document.documentElement.dir = getDirection(lang);
}
