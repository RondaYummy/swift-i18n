import { EventEmitter } from "events";
import { resolveInitialLang, persistLang, detectLanguage } from "./language.js";
import { BundlesMap, LocaleBundle, MessageCompiler, Options, TranslationKey } from "./types/index.js";
import { escapeParams, sanitizeHtml } from "./utils/escape.js";

export class SwiftI18n extends EventEmitter {
  private bundles: BundlesMap = {};
  private currentLang: string;
  private fallback?: string;
  private supportedLangs: string[] = [];
  private escapeParameter?: boolean;
  private warnOnMissing: boolean = true;
  private messageCompiler?: MessageCompiler;
  private loader: (lang: string) => Promise<LocaleBundle>;

  private warn(msg: string) {
    if (this.warnOnMissing) console.warn("[swift-i18n] " + msg);
  }

  constructor(options?: Options) {
    super();
    if (!options?.loader) throw new Error("No loader provided for swift-i18n");

    this.loader = options?.loader;
    if (options.supportedLangs?.length) {
      this.supportedLangs = options.supportedLangs;
      this.currentLang = detectLanguage(
        this.supportedLangs,
        options.defaultLang
      );
    } else {
      this.currentLang = resolveInitialLang(options.defaultLang);
    }
    this.fallback = options?.fallbackLang;
    this.escapeParameter = options?.escapeParameter;
    if (options?.warnOnMissing === false) {
      this.warnOnMissing = options?.warnOnMissing;
    }
    if (options?.messageCompiler) {
      this.messageCompiler = options.messageCompiler;
    }
  }

  get lang() {
    return this.currentLang;
  }

  get fallbackLang() {
    return this.fallback;
  }

  get locales() {
    return this.supportedLangs;
  }

  get allBundles() {
    return this.bundles;
  }

  async init(lang?: string) {
    if (lang) this.currentLang = lang;
    await this.load(this.currentLang);
    if (this.fallback) {
      const bundle = await this.loader(this.fallback);
      this.bundles[this.fallback] = bundle;
    }
  }

  async load(lang: string) {
    const bundle = await this.loader(lang);
    this.bundles[lang] = bundle;
    this.currentLang = lang;
    persistLang(lang);
    this.emit("languageChanged", lang);
  }

  async changeLanguage(lang: string) {
    if (lang === this.currentLang) return;

    if (this.supportedLangs.length && !this.supportedLangs.includes(lang)) {
      this.warn(
        `Language "${lang}" is not in supportedLangs: [${this.supportedLangs.join(
          ", "
        )}]`
      );
      return;
    }

    this.emit("languageChanging", lang);
    await this.load(lang);
  }

  resolveKey(
    bundle: any,
    parts: string[],
    lang?: string,
    fullKey?: string,
    isFallback?: boolean
  ): string | undefined {
    let cur = bundle;
    for (const p of parts) {
      if (cur && p in cur) {
        cur = cur[p];
      } else {
        this.warn(
          `Missing key "${fullKey ?? parts.join(".")}" in lang "${
            lang ?? "unknown"
          }"`
        );
        return undefined;
      }
    }
    if (typeof cur !== "string") {
      this.warn(
        `Key "${fullKey ?? parts.join(".")}" is not a string in lang "${
          lang ?? "unknown"
        }"`
      );
      return undefined;
    }

    if (isFallback) {
      this.warn(
        `Fall back to translate the keypath '${fullKey}' with '${lang}' locale.`
      );
    }
    return cur;
  }

  t(
    key: TranslationKey,
    vars?: Record<string, any>,
    options?: { escapeParameter?: boolean }
  ): string; // type-safe
  t(
    key: string,
    vars?: Record<string, any>,
    options?: { escapeParameter?: boolean }
  ): string {
    const message = this.lookup(key);
    if (!message) {
      this.warn(`No bundle loaded for lang "${this.currentLang}"`);
      return key;
    }

    // Links are resolved in the message itself, before any values are inserted,
    // so "@:key" or "{name}" inside a value always stays plain text.
    const template = this.expandLinks(message, [key]);
    const useEscape = options?.escapeParameter ?? this.escapeParameter ?? false;
    const result = vars
      ? this.format(template, key, useEscape ? escapeParams(vars) : vars)
      : template;

    return useEscape && typeof result === "string"
      ? sanitizeHtml(result)
      : result;
  }

  private lookup(key: string): string | undefined {
    const parts = key.split(".");
    return (
      this.resolveKey(
        this.bundles[this.currentLang],
        parts,
        this.currentLang,
        key
      ) ??
      (this.fallback
        ? this.resolveKey(
            this.bundles[this.fallback],
            parts,
            this.fallback,
            key,
            true
          )
        : undefined)
    );
  }

  /** Replaces linked keys (@:some.key) with their messages. */
  private expandLinks(message: string, path: string[]): string {
    return message.replace(/@:(\w+(?:\.\w+)*)/g, (_, refKey: string) => {
      if (path.includes(refKey)) {
        this.warn(`Circular link: ${[...path, refKey].join(" -> ")}`);
        return refKey;
      }
      const linked = this.lookup(refKey);
      return linked ? this.expandLinks(linked, [...path, refKey]) : refKey;
    });
  }

  private format(
    template: string,
    key: string,
    vars: Record<string, any>
  ): string {
    // --- ICU integration hook ---
    if (this.messageCompiler) {
      try {
        const fn = this.messageCompiler(template, {
          locale: this.currentLang,
          key,
        });
        return fn({ values: vars, locale: this.currentLang, key });
      } catch (err) {
        this.warn(
          `Formatter error for key "${key}": ${(err as Error).message}`
        );
      }
    }

    return template.replace(/\{([^{}]+)\}/g, (placeholder, name: string) =>
      Object.prototype.hasOwnProperty.call(vars, name)
        ? String(vars[name])
        : placeholder
    );
  }

  plural(baseKey: string, count: number, vars?: Record<string, any>) {
    const pr = new Intl.PluralRules(this.currentLang);
    const form = pr.select(count); // 'one', 'other', 'few', ...
    const tryKey = `${baseKey}_${form}`;
    const res = this.t(tryKey, { ...(vars || {}), count });
    if (res === tryKey) {
      return this.t(baseKey, { ...(vars || {}), count });
    }
    return res;
  }

  availableLocales() {
    return Object.keys(this.bundles);
  }
}
