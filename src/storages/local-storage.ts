import { LANG_KEY } from "../constants/index.js";

export function lsSetLang(lang: string, key = LANG_KEY) {
  try {
    localStorage.setItem(key, lang);
  } catch (error) {
    console.error(error);
  }
}

export function lsGetLanguage(key = LANG_KEY): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
