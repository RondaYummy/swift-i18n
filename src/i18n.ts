import { EventEmitter } from "./emitter.js";
import { formatCurrency, formatDate, formatNumber } from "./formats.js";
import { detectLanguage, persistLang, resolveInitialLang } from "./language.js";
import { toIntlLocale } from "./locale.js";
import { parseRich, protectValues, type RichNode } from "./rich.js";
import type {
  BundlesMap,
  FallbackLang,
  I18nState,
  LocaleBundle,
  MessageCompiler,
  Options,
  PluralArgs,
  PluralKey,
  TranslateArgs,
  TranslateOptions,
  TranslationKey,
} from "./types/index.js";
import { escapeParams, sanitizeHtml } from "./utils/escape.js";

export interface SwiftI18nEvents {
  languageChanging: [lang: string];
  languageChanged: [lang: string];
  /** More messages of the current language were loaded. */
  messagesChanged: [];
}

interface FoundMessage {
  message: string;
  lang: string;
  key: string;
}

function hasOwn(value: any, key: string): boolean {
  return (
    typeof value === "object" && value !== null && Object.prototype.hasOwnProperty.call(value, key)
  );
}

function getPath(bundle: any, key: string): unknown {
  let current = bundle;
  for (const part of key.split(".")) {
    if (!hasOwn(current, part)) return undefined;
    current = current[part];
  }
  return current;
}

export class SwiftI18n extends EventEmitter<SwiftI18nEvents> {
  private bundles: BundlesMap = {};
  private currentLang: string;
  private fallback?: FallbackLang;
  private supportedLangs: string[];
  private escapeParameter: boolean;
  private warnOnMissing: boolean;
  private returnEmptyString: boolean;
  private messageCompiler?: MessageCompiler;
  private loader?: Options["loader"];
  private namespaceLoader?: Options["namespaceLoader"];
  private namespaces: Set<string>;
  private chains = new Map<string, string[]>();
  private pluralRules = new Map<string, Intl.PluralRules>();
  private requests = new Map<string, Promise<LocaleBundle>>();
  /** The latest language request; an older one must not override it. */
  private pending?: { lang: string; promise: Promise<void> };

  constructor(options?: Options) {
    super();
    if (!options || (!options.loader && !options.initialState)) {
      throw new Error("No loader provided for swift-i18n");
    }

    const { initialState } = options;
    this.loader = options.loader;
    this.namespaceLoader = options.namespaceLoader;
    this.supportedLangs = options.supportedLangs ?? [];
    this.fallback = options.fallbackLang;
    this.escapeParameter = options.escapeParameter ?? false;
    this.warnOnMissing = options.warnOnMissing ?? true;
    this.returnEmptyString = options.returnEmptyString ?? false;
    this.messageCompiler = options.messageCompiler;
    this.namespaces = new Set([...(options.namespaces ?? []), ...(initialState?.namespaces ?? [])]);
    this.bundles = { ...initialState?.messages };
    this.currentLang =
      initialState?.lang ??
      options.lang ??
      (this.supportedLangs.length
        ? detectLanguage(this.supportedLangs, options.defaultLang)
        : resolveInitialLang(options.defaultLang));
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

  availableLocales() {
    return Object.keys(this.bundles);
  }

  /** The current language with its messages, to be passed to the browser as `initialState`. */
  getState(): I18nState {
    const messages: BundlesMap = {};
    for (const lang of this.chain(this.currentLang)) {
      if (this.bundles[lang]) messages[lang] = this.bundles[lang];
    }
    return { lang: this.currentLang, messages, namespaces: [...this.namespaces] };
  }

  // --- Loading ---

  async init(lang?: string) {
    if (lang) this.currentLang = lang;
    await this.request(this.currentLang, false);
  }

  /** Loads the messages (again, if they are already loaded) and switches to the language. */
  load(lang: string): Promise<void> {
    return this.request(lang, true);
  }

  async changeLanguage(lang: string) {
    if (this.pending?.lang === lang) return this.pending.promise;
    if (!this.pending && lang === this.currentLang) return;

    if (this.supportedLangs.length && !this.supportedLangs.includes(lang)) {
      this.warn(`Language "${lang}" is not in supportedLangs: [${this.supportedLangs.join(", ")}]`);
      return;
    }

    this.emit("languageChanging", lang);
    if (this.chain(lang).every((item) => this.isLoaded(item))) {
      this.activate(lang);
    } else {
      await (this.bundles[lang] ? this.request(lang, false) : this.load(lang));
    }
  }

  /** Loads namespaces for the current language and keeps them loaded for the next ones. */
  async loadNamespace(...names: string[]) {
    const added = names.filter((name) => !this.namespaces.has(name));
    added.forEach((name) => this.namespaces.add(name));
    try {
      let lang: string;
      do {
        lang = this.currentLang;
        await this.fetchChain(lang);
      } while (lang !== this.currentLang);
    } catch (err) {
      // Otherwise every later language change would fail too
      added.forEach((name) => this.namespaces.delete(name));
      throw err;
    }
    if (added.length) this.emit("messagesChanged");
  }

  private request(lang: string, refresh: boolean): Promise<void> {
    const request = { lang, promise: Promise.resolve() };
    this.pending = request;
    request.promise = this.fetchAndActivate(request, refresh);
    return request.promise;
  }

  private async fetchAndActivate(request: { lang: string }, refresh: boolean) {
    try {
      await this.fetchChain(request.lang, refresh);
    } catch (err) {
      if (this.pending === request) this.pending = undefined;
      throw err;
    }
    // Another language was requested in the meantime: keep the messages, do not switch
    if (this.pending === request) this.activate(request.lang);
  }

  private activate(lang: string) {
    this.pending = undefined;
    this.currentLang = lang;
    persistLang(lang);
    this.emit("languageChanged", lang);
  }

  private async fetchChain(lang: string, refresh = false) {
    await Promise.all(
      this.chain(lang).map((item) => this.fetchLanguage(item, refresh && item === lang))
    );
  }

  private missingNamespaces(bundle: LocaleBundle) {
    return [...this.namespaces].filter((name) => !hasOwn(bundle, name));
  }

  private isLoaded(lang: string) {
    const bundle = this.bundles[lang];
    return !!bundle && !this.missingNamespaces(bundle).length;
  }

  private async fetchLanguage(lang: string, refresh: boolean) {
    let bundle = refresh ? undefined : this.bundles[lang];
    if (!bundle) {
      bundle = { ...(await this.fetchOnce(lang, refresh, () => this.runLoader(lang))) };
    }

    // Repeated, because a namespace may be requested while others are loading
    for (;;) {
      const missing = this.missingNamespaces(bundle);
      if (!missing.length) break;
      const parts = await Promise.all(
        missing.map((name) =>
          this.fetchOnce(`${lang}/${name}`, refresh, () => this.runNamespaceLoader(lang, name))
        )
      );
      bundle = { ...bundle };
      for (const [index, name] of missing.entries()) bundle[name] = parts[index] ?? {};
    }
    this.bundles[lang] = bundle;
  }

  private async runLoader(lang: string) {
    if (!this.loader) throw new Error("No loader provided for swift-i18n");
    return this.loader(lang);
  }

  private async runNamespaceLoader(lang: string, name: string) {
    if (!this.namespaceLoader) {
      throw new Error("No namespaceLoader provided for swift-i18n");
    }
    return this.namespaceLoader(lang, name);
  }

  /** Loads every part once, also for simultaneous callers. A failed request can be repeated. */
  private fetchOnce(id: string, refresh: boolean, load: () => Promise<LocaleBundle>) {
    const known = this.requests.get(id);
    if (known && !refresh) return known;
    const request = load().catch((err) => {
      if (this.requests.get(id) === request) this.requests.delete(id);
      throw err;
    });
    this.requests.set(id, request);
    return request;
  }

  /** The language followed by its fallbacks, without duplicates. */
  private chain(lang: string): string[] {
    let chain = this.chains.get(lang);
    if (!chain) {
      const { fallback } = this;
      const list =
        typeof fallback === "object" && !Array.isArray(fallback)
          ? (fallback[lang] ?? fallback.default)
          : fallback;
      chain = [...new Set([lang].concat(list ?? []))];
      this.chains.set(lang, chain);
    }
    return chain;
  }

  // --- Translation ---

  t<Key extends TranslationKey>(key: Key, ...args: TranslateArgs<Key>): string {
    const [vars, options] = args as [Record<string, any>?, TranslateOptions?];
    const found = this.lookup(key);
    return found ? this.render(found, vars, options) : key;
  }

  plural<Key extends PluralKey>(key: Key, count: number, ...args: PluralArgs<Key>): string {
    const [vars, options] = args as [Record<string, any>?, TranslateOptions?];
    const found = this.lookupPlural(key, count);
    return found ? this.render(found, { ...vars, count }, options) : key;
  }

  /**
   * Translates a message with tags such as `Read <link>the terms</link>` into
   * a tree, so that a UI framework can render the tags as components.
   */
  rich(key: string, vars?: Record<string, any>, count?: number): RichNode[] {
    const found = count === undefined ? this.lookup(key) : this.lookupPlural(key, count);
    if (!found) return [key];
    const values = count === undefined ? vars : { ...vars, count };
    return parseRich(
      this.render(found, values && protectValues(values), { escapeParameter: false })
    );
  }

  /** Formats a number for the current language. */
  n(value: number, options?: Intl.NumberFormatOptions): string {
    return formatNumber(value, this.currentLang, options);
  }

  /** Formats a date for the current language. */
  d(value: Date | number, options?: Intl.DateTimeFormatOptions): string {
    return formatDate(value, this.currentLang, options);
  }

  /** Formats an amount of money for the current language. */
  currency(value: number, currency: string, options?: Intl.NumberFormatOptions): string {
    return formatCurrency(value, currency, this.currentLang, options);
  }

  private warn(msg: string) {
    if (this.warnOnMissing) console.warn("[swift-i18n] " + msg);
  }

  private isUsable(value: unknown): value is string {
    return typeof value === "string" && (value !== "" || this.returnEmptyString);
  }

  private warnAboutFallback(key: string, lang: string) {
    if (lang !== this.currentLang) {
      this.warn(`Fall back to translate the keypath '${key}' with '${lang}' locale.`);
    }
  }

  private lookup(key: string): FoundMessage | undefined {
    for (const lang of this.chain(this.currentLang)) {
      const bundle = this.bundles[lang];
      const message = getPath(bundle, key);
      if (this.isUsable(message)) {
        this.warnAboutFallback(key, lang);
        return { message, lang, key };
      }
      if (!bundle) this.warn(`No bundle loaded for lang "${lang}"`);
      else if (message === undefined) this.warn(`Missing key "${key}" in lang "${lang}"`);
      else if (message === "") this.warn(`Key "${key}" is empty in lang "${lang}"`);
      else this.warn(`Key "${key}" is not a string in lang "${lang}"`);
    }
    return undefined;
  }

  private lookupPlural(baseKey: string, count: number): FoundMessage | undefined {
    // Each language has its own plural forms, so the form is selected per language
    for (const lang of this.chain(this.currentLang)) {
      const form = this.selectPluralForm(lang, count); // 'one', 'other', 'few', ...
      for (const key of [`${baseKey}_${form}`, baseKey]) {
        const message = getPath(this.bundles[lang], key);
        if (this.isUsable(message)) {
          this.warnAboutFallback(key, lang);
          return { message, lang, key };
        }
      }
    }
    this.warn(`Missing plural key "${baseKey}" in lang "${this.currentLang}"`);
    return undefined;
  }

  private selectPluralForm(lang: string, count: number): string {
    let rules = this.pluralRules.get(lang);
    if (!rules) {
      rules = new Intl.PluralRules(toIntlLocale(lang));
      this.pluralRules.set(lang, rules);
    }
    return rules.select(count);
  }

  private render(
    found: FoundMessage,
    vars?: Record<string, any>,
    options?: TranslateOptions
  ): string {
    // Links are resolved in the message itself, before any values are inserted,
    // so "@:key" or "{name}" inside a value always stays plain text.
    const template = this.expandLinks(found.message, [found.key]);
    const useEscape = options?.escapeParameter ?? this.escapeParameter;
    const result = vars
      ? this.format(template, found, useEscape ? escapeParams(vars) : vars)
      : template;

    return useEscape && typeof result === "string" ? sanitizeHtml(result) : result;
  }

  /** Replaces linked keys (@:some.key) with their messages. */
  private expandLinks(message: string, path: string[]): string {
    return message.replace(/@:(\w+(?:\.\w+)*)/g, (_, refKey: string) => {
      if (path.includes(refKey)) {
        this.warn(`Circular link: ${[...path, refKey].join(" -> ")}`);
        return refKey;
      }
      const linked = this.lookup(refKey);
      return linked ? this.expandLinks(linked.message, [...path, refKey]) : refKey;
    });
  }

  private format(template: string, { lang, key }: FoundMessage, vars: Record<string, any>): string {
    // --- ICU integration hook ---
    if (this.messageCompiler) {
      try {
        const locale = toIntlLocale(lang);
        const fn = this.messageCompiler(template, { locale, key });
        return fn({ values: vars, locale, key });
      } catch (err) {
        this.warn(`Formatter error for key "${key}": ${(err as Error).message}`);
      }
    }

    return template.replace(/\{([^{}]+)\}/g, (placeholder, name: string) =>
      hasOwn(vars, name) ? String(vars[name]) : placeholder
    );
  }
}
