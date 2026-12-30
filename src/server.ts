import { LANG_KEY } from "./constants/index.js";
import { matchLanguage } from "./locale.js";
import { readCookie } from "./storages/cookie.js";
import type { I18nState } from "./types/index.js";

export interface RequestLanguageOptions {
  supportedLangs: string[];
  defaultLang: string;
  /** The `Cookie` request header. */
  cookie?: string | null;
  /** The name of the cookie, if the `storage` option of the application changes it. */
  cookieName?: string;
  /** The `Accept-Language` request header. */
  acceptLanguage?: string | null;
  /** Languages to show instead of those that are not supported: `{ ru: "uk" }`. */
  languageAliases?: Record<string, string>;
}

// Browsers send less than 200 characters. A longer header can only be made to keep the
// server busy: matching a locale takes time that grows with the square of its length.
const MAX_HEADER = 1024;

function parseAcceptLanguage(header: string): string[] {
  const items = header.slice(0, MAX_HEADER).split(",");
  // The limit may have cut the last one in half: "uk-Latn" must not be read as "uk"
  if (header.length > MAX_HEADER) items.pop();
  return items
    .map((item) => {
      const [lang, ...params] = item.trim().split(";");
      const quality = params.map((param) => /^\s*q=([\d.]+)\s*$/i.exec(param)?.[1]).find(Boolean);
      return { lang: lang.trim(), quality: quality === undefined ? 1 : Number(quality) };
    })
    .filter(({ lang, quality }) => lang && lang !== "*" && quality > 0)
    .sort((a, b) => b.quality - a.quality)
    .map(({ lang }) => lang);
}

/** Chooses the language of an HTTP request: the saved cookie first, then the browser preferences. */
export function detectRequestLanguage(options: RequestLanguageOptions): string {
  const { supportedLangs, defaultLang, cookie, acceptLanguage, languageAliases } = options;
  const saved = cookie ? readCookie(cookie, options.cookieName ?? LANG_KEY) : null;
  if (saved && supportedLangs.includes(saved)) return saved;
  const preferred = parseAcceptLanguage(acceptLanguage ?? "");
  return matchLanguage(preferred, supportedLangs, languageAliases) ?? defaultLang;
}

/** Serializes the state for an inline `<script>`; translations cannot close the script element. */
export function serializeState(state: I18nState): string {
  return JSON.stringify(state)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
