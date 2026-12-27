import { LANG_KEY } from './constants/index.js';
import { getCookie, setCookie } from './storages/cookie.js';
import { lsGetLanguage, lsSetLang } from './storages/local-storage.js';

// Node.js also defines `navigator`, so only `document` tells a browser from a server.
const isServer = () => typeof document === 'undefined';

export function detectLanguage(supported: string[], fallback = 'en'): string {
  if (isServer()) return fallback;

  // Cookie
  const cookieLang = getCookie(LANG_KEY);
  if (cookieLang) return cookieLang;

  // Local Storage
  const storedLang = lsGetLanguage();
  if (storedLang && supported.includes(storedLang)) {
    return storedLang;
  }

  // Browser
  const browserLang = navigator.language.split('-')[0];
  if (supported.includes(browserLang)) {
    return browserLang;
  }

  return fallback;
}

export function resolveInitialLang(defaultLang: string): string {
  if (isServer()) return defaultLang;

  try {
    const storedLang = lsGetLanguage();
    if (storedLang) {
      return storedLang;
    }

    const browserLang = navigator.language.split('-')[0];
    return browserLang || defaultLang;
  } catch {
    return defaultLang;
  }
}

export function persistLang(lang: string) {
  if (isServer()) return;

  lsSetLang(lang);
  setCookie(LANG_KEY, lang, 30);
  document.documentElement.lang = lang;
}
