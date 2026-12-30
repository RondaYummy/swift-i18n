import { EventEmitter } from "./emitter.js";
import { getErrorInfo } from "./errors.js";
import { ERRORS, HTML, TRANS, turnedOff, WARNINGS } from "./flags.js";
import {
  cached,
  formatCurrency,
  formatDate,
  formatNumber,
  type CurrencyOptions,
  type DateInput,
} from "./formats.js";
import {
  createStorage,
  detectLanguage,
  resolveInitialLang,
  saveLang,
  setPageLang,
} from "./language.js";
import { getDirection, toIntlLocale } from "./locale.js";
import { parseRich, protectValues, type RichNode } from "./rich.js";
import type {
  BundlesMap,
  ChangeLanguageOptions,
  FallbackLang,
  Formats,
  I18nState,
  LocaleBundle,
  MessageCompiler,
  MessageFunction,
  MissingMessage,
  Options,
  OrdinalArgs,
  OrdinalKey,
  PluralArgs,
  PluralKey,
  TranslateArgs,
  TranslateOptions,
  TranslationKey,
} from "./types/index.js";
import { escapeParams, sanitizeHtml } from "./utils/escape.js";

/** Names that work without the `formats` option. */
const DATE_FORMATS: Record<string, Intl.DateTimeFormatOptions> = {
  short: { dateStyle: "short" },
  medium: { dateStyle: "medium" },
  long: { dateStyle: "long" },
  full: { dateStyle: "full" },
  time: { timeStyle: "short" },
  datetime: { dateStyle: "medium", timeStyle: "short" },
};

export interface SwiftI18nEvents {
  languageChanging: [lang: string];
  languageChanged: [lang: string];
  /** More messages of the current language were loaded, or the defaults of formats changed. */
  messagesChanged: [];
}

interface FoundMessage {
  message: string;
  lang: string;
  key: string;
  /** The message with resolved links, split into text and names of variables in turn. */
  parts?: string[];
}

/** Base messages that a language lacks, put into its file by the Vite plugin. */
const FALLBACK = "@fallback";

interface LanguageRequest {
  lang: string;
  /** Remember the language for the next visit. */
  save: boolean;
  promise: Promise<void>;
}

/** What selects a variant of a message. */
export interface MessageSelector {
  count?: number;
  /** Use the forms for "1st, 2nd, 3rd" instead of "1 item, 2 items". */
  ordinal?: boolean;
  context?: string;
}

function hasOwn(value: any, key: string): boolean {
  return (
    typeof value === "object" && value !== null && Object.prototype.hasOwnProperty.call(value, key)
  );
}

/** Whether `id` was not seen recently. The memory is limited, so it may forget. */
function isNew(seen: Set<string>, id: string) {
  if (seen.has(id)) return false;
  if (seen.size >= 1000) seen.clear();
  seen.add(id);
  return true;
}

/** A key with dots may be a path through objects or a name of its own: `"a.b": "text"`. */
function getPath(bundle: any, key: string): unknown {
  if (hasOwn(bundle, key)) return bundle[key];
  const dot = key.indexOf(".");
  if (dot < 0) return undefined;
  const head = key.slice(0, dot);
  return hasOwn(bundle, head) ? getPath(bundle[head], key.slice(dot + 1)) : undefined;
}

export class SwiftI18n extends EventEmitter<SwiftI18nEvents> {
  /** The `firstDayOfWeek` option. */
  readonly firstDay?: Options["firstDayOfWeek"];
  private bundles_: BundlesMap = {};
  private currentLang_: string;
  private fallback_?: FallbackLang;
  /** `defaultLang`, until a detected language turns out to have messages. */
  private rescue_?: string;
  private supportedLangs_: string[];
  private intlLocales_: Record<string, string>;
  /** Whether languages that nobody chose are remembered too. */
  private saveAlways_: boolean;
  /** The current language is not remembered. */
  private unsaved_: boolean;
  private escapeParameter_: boolean;
  private warnOnMissing_: boolean;
  private returnEmptyString_: boolean;
  private messageCompiler_?: MessageCompiler;
  private onMissing_?: Options["onMissing"];
  private reported_ = new Set<string>();
  /** Warnings that were already printed, because components render many times. */
  private warned_ = new Set<string>();
  /** Results of `messageCompiler`, which may be slow to create. */
  private compiled_ = new Map<string, MessageFunction>();
  private storage_: ReturnType<typeof createStorage>;
  /** How many times `setMessages()` was called for a language. */
  private edits_ = new Map<string, number>();
  private htmlLang_?: boolean;
  private htmlDir_?: boolean;
  private isolate_?: boolean;
  private formats_: Formats;
  private errors_: NonNullable<Options["errors"]>;
  private defaultTimeZone_?: string;
  private defaultCurrency_?: string;
  private loader_?: Options["loader"];
  private namespaceLoader_?: Options["namespaceLoader"];
  private namespaces_: Set<string>;
  private chains_ = new Map<string, string[]>();
  /** Messages of the current language that were already found. */
  private found_ = new Map<string, FoundMessage>();
  private pluralRules_ = new Map<string, Intl.PluralRules>();
  private requests_ = new Map<string, Promise<LocaleBundle>>();
  /** The latest language request; an older one must not override it. */
  private pending_?: LanguageRequest;

  constructor(options?: Options) {
    super();
    if (!options || (!options.loader && !options.initialState)) {
      throw new Error("No loader provided for swift-i18n");
    }

    const { initialState } = options;
    this.loader_ = options.loader;
    this.namespaceLoader_ = options.namespaceLoader;
    this.supportedLangs_ = options.supportedLangs ?? [];
    this.intlLocales_ = options.intlLocales ?? {};
    this.saveAlways_ = options.persist !== "choice";
    this.unsaved_ = !this.saveAlways_;
    this.fallback_ = options.fallbackLang;
    this.escapeParameter_ = options.escapeParameter ?? false;
    this.warnOnMissing_ = options.warnOnMissing ?? true;
    this.returnEmptyString_ = options.returnEmptyString ?? false;
    this.messageCompiler_ = options.messageCompiler;
    this.onMissing_ = options.onMissing;
    this.formats_ = options.formats ?? {};
    this.errors_ = options.errors ?? {};
    this.defaultTimeZone_ = initialState?.timeZone ?? options.timeZone;
    this.defaultCurrency_ = initialState?.currency ?? options.currency;
    this.firstDay = options.firstDayOfWeek;
    this.storage_ = createStorage(options.storage);
    this.htmlLang_ = options.htmlLang;
    this.htmlDir_ = options.htmlDir;
    this.isolate_ = options.isolate;
    this.namespaces_ = new Set([
      ...(options.namespaces ?? []),
      ...(initialState?.namespaces ?? []),
    ]);
    // Without a prototype, so that only loaded languages are found in it
    this.bundles_ = Object.assign(Object.create(null), initialState?.messages);
    const chosen = initialState?.lang ?? options.lang;
    if (!chosen) this.rescue_ = options.defaultLang;
    this.currentLang_ =
      chosen ??
      (this.supportedLangs_.length
        ? detectLanguage(
            this.supportedLangs_,
            options.defaultLang,
            options.languageAliases,
            this.storage_
          )
        : resolveInitialLang(options.defaultLang, this.storage_));
    options.onCreate?.(this);
  }

  get lang() {
    return this.currentLang_;
  }

  /** The locale of the current language for `Intl`, see the `intlLocales` option. */
  get intlLocale() {
    return this.toIntl_(this.currentLang_);
  }

  /** The direction of the current language, for the `dir` attribute. */
  get dir() {
    return getDirection(this.intlLocale);
  }

  get fallbackLang() {
    return this.fallback_;
  }

  /** The default time zone. */
  get timeZone() {
    return this.defaultTimeZone_;
  }

  get locales() {
    return this.supportedLangs_;
  }

  get allBundles() {
    return this.bundles_;
  }

  availableLocales() {
    return Object.keys(this.bundles_);
  }

  /** The current language with its messages, to be passed to the browser as `initialState`. */
  getState(): I18nState {
    const messages: BundlesMap = {};
    for (const lang of this.chain_(this.currentLang_)) {
      if (this.bundles_[lang]) messages[lang] = this.bundles_[lang];
    }
    return {
      lang: this.currentLang_,
      messages,
      namespaces: [...this.namespaces_],
      timeZone: this.defaultTimeZone_,
      currency: this.defaultCurrency_,
    };
  }

  // --- Loading ---

  /**
   * Loads the messages of the current language. If it was detected and they cannot be
   * loaded, switches to `defaultLang`, so that the application still starts.
   */
  async init(lang?: string) {
    if (lang) this.currentLang_ = lang;
    this.found_.clear();
    try {
      await this.request_(this.currentLang_, false, this.saveAlways_);
    } catch (err) {
      // Not if the application chose the language, or another one was requested meanwhile
      if (lang || !this.rescue_ || this.pending_) throw err;
      if (WARNINGS) this.warn_(`Using "${this.rescue_}": ${err}`);
      // Not saved: the failure may be temporary
      await this.request_(this.rescue_, false, false);
    }
  }

  /** Loads the messages (again, if they are already loaded) and switches to the language. */
  load(lang: string): Promise<void> {
    return this.request_(lang, true, this.saveAlways_);
  }

  async changeLanguage(lang: string, options?: ChangeLanguageOptions) {
    const save = options?.persist ?? true;
    if (this.pending_?.lang === lang) {
      this.pending_.save ||= save;
      return this.pending_.promise;
    }
    if (!this.pending_ && lang === this.currentLang_) {
      // A detected language becomes a choice when a user selects it
      if (save && this.unsaved_) this.save_();
      return;
    }

    if (this.supportedLangs_.length && !this.supportedLangs_.includes(lang)) {
      if (WARNINGS)
        this.warn_(
          `Language "${lang}" is not in supportedLangs: [${this.supportedLangs_.join(", ")}]`
        );
      return;
    }

    this.emit("languageChanging", lang);
    if (this.chain_(lang).every((item) => this.isLoaded_(item))) {
      this.activate_(lang, save);
    } else {
      const promise = this.bundles_[lang] ? this.request_(lang, false, save) : this.load(lang);
      // `load()` itself does not know who chose the language
      if (this.pending_?.lang === lang) this.pending_.save = save;
      await promise;
    }
  }

  /** Loads namespaces for the current language and keeps them loaded for the next ones. */
  async loadNamespace(...names: string[]) {
    const added = names.filter((name) => !this.namespaces_.has(name));
    added.forEach((name) => this.namespaces_.add(name));
    try {
      let lang: string;
      do {
        lang = this.currentLang_;
        await this.fetchChain_(lang);
      } while (lang !== this.currentLang_);
    } catch (err) {
      // Otherwise every later language change would fail too
      added.forEach((name) => this.namespaces_.delete(name));
      throw err;
    }
    if (added.length) this.emit("messagesChanged");
  }

  /** Replaces the messages of a language, or of one namespace, without loading them. */
  setMessages(lang: string, messages: LocaleBundle, namespace?: string) {
    this.edits_.set(lang, (this.edits_.get(lang) ?? 0) + 1);
    const bundle = this.bundles_[lang] ?? {};
    const kept = [...this.namespaces_, FALLBACK].filter((name) => hasOwn(bundle, name));
    this.store_(
      lang,
      namespace
        ? { ...bundle, [namespace]: messages }
        : { ...messages, ...Object.fromEntries(kept.map((name) => [name, bundle[name]])) }
    );
    this.emit("messagesChanged");
  }

  private store_(lang: string, bundle: LocaleBundle) {
    this.bundles_[lang] = bundle;
    this.forget_();
  }

  private request_(lang: string, refresh: boolean, save: boolean): Promise<void> {
    const request = { lang, save, promise: Promise.resolve() };
    this.pending_ = request;
    request.promise = this.fetchAndActivate_(request, refresh);
    return request.promise;
  }

  private async fetchAndActivate_(request: LanguageRequest, refresh: boolean) {
    try {
      await this.fetchChain_(request.lang, refresh);
    } catch (err) {
      if (this.pending_ === request) this.pending_ = undefined;
      throw err;
    }
    // Another language was requested in the meantime: keep the messages, do not switch
    if (this.pending_ === request) this.activate_(request.lang, request.save);
  }

  private activate_(lang: string, save: boolean) {
    this.pending_ = undefined;
    this.rescue_ = undefined;
    this.currentLang_ = lang;
    // Links of a message lead to messages of the current language
    this.forget_();
    setPageLang(lang, this.htmlLang_, this.htmlDir_);
    this.unsaved_ = true;
    if (save) this.save_();
    this.emit("languageChanged", lang);
  }

  private save_() {
    this.unsaved_ = false;
    saveLang(this.currentLang_, this.storage_);
  }

  private forget_() {
    this.found_.clear();
    this.compiled_.clear();
  }

  private toIntl_(lang: string) {
    return toIntlLocale(hasOwn(this.intlLocales_, lang) ? this.intlLocales_[lang] : lang);
  }

  /** Fails only without the language itself: a fallback is tried again next time. */
  private async fetchChain_(lang: string, refresh = false) {
    await Promise.all(
      this.chain_(lang).map((item) => {
        const loading = this.fetchLanguage_(item, refresh && item === lang);
        if (item === lang) return loading;
        return loading.catch((err) => {
          if (WARNINGS) this.warn_(`Fallback "${item}" is not loaded: ${err}`);
        });
      })
    );
  }

  private missingNamespaces_(bundle: LocaleBundle) {
    return [...this.namespaces_].filter((name) => !hasOwn(bundle, name));
  }

  private isLoaded_(lang: string) {
    const bundle = this.bundles_[lang];
    return !!bundle && !this.missingNamespaces_(bundle).length;
  }

  private async fetchLanguage_(lang: string, refresh: boolean): Promise<void> {
    const edits = this.edits_.get(lang);
    let bundle = refresh ? undefined : this.bundles_[lang];
    if (!bundle) {
      bundle = { ...(await this.fetchOnce_(lang, refresh, () => this.runLoader_(lang))) };
    }

    // Repeated, because a namespace may be requested while others are loading
    for (;;) {
      const missing = this.missingNamespaces_(bundle);
      if (!missing.length) break;
      const parts = await Promise.all(
        missing.map((name) =>
          this.fetchOnce_(`${lang}/${name}`, refresh, () => this.runNamespaceLoader_(lang, name))
        )
      );
      bundle = { ...bundle };
      for (const [index, name] of missing.entries()) {
        const { [FALLBACK]: extra, ...messages }: any = parts[index] ?? {};
        bundle[name] = messages;
        if (extra) {
          const { messages: others } = (bundle as any)[FALLBACK] ?? {};
          bundle[FALLBACK] = { ...extra, messages: { ...others, [name]: extra.messages } };
        }
      }
    }
    // `setMessages()` was called meanwhile: its messages are newer, only add namespaces
    if (this.edits_.get(lang) !== edits) return this.fetchLanguage_(lang, false);
    this.store_(lang, bundle);
  }

  private async runLoader_(lang: string) {
    if (!this.loader_) throw new Error("No loader provided for swift-i18n");
    return this.loader_(lang);
  }

  private async runNamespaceLoader_(lang: string, name: string) {
    if (!this.namespaceLoader_) {
      throw new Error("No namespaceLoader provided for swift-i18n");
    }
    return this.namespaceLoader_(lang, name);
  }

  /** Loads every part once, also for simultaneous callers. A failed request can be repeated. */
  private fetchOnce_(id: string, refresh: boolean, load: () => Promise<LocaleBundle>) {
    const known = this.requests_.get(id);
    if (known && !refresh) return known;
    const request = load().catch((err) => {
      if (this.requests_.get(id) === request) this.requests_.delete(id);
      throw err;
    });
    this.requests_.set(id, request);
    return request;
  }

  /** The language followed by its fallbacks, without duplicates. */
  private chain_(lang: string): string[] {
    let chain = this.chains_.get(lang);
    if (!chain) {
      const fallback = this.fallback_;
      const list =
        typeof fallback === "object" && !Array.isArray(fallback)
          ? hasOwn(fallback, lang)
            ? fallback[lang]
            : fallback.default
          : fallback;
      chain = [...new Set([lang].concat(list ?? []))];
      this.chains_.set(lang, chain);
    }
    return chain;
  }

  // --- Translation ---

  t<Key extends TranslationKey>(key: Key, ...args: TranslateArgs<Key>): string {
    const [vars, options] = args as [Record<string, any>?, TranslateOptions?];
    return this.translate_(key, vars, options);
  }

  /** Selects the form for a quantity: "1 item", "5 items". */
  plural<Key extends PluralKey>(key: Key, count: number, ...args: PluralArgs<Key>): string {
    const [vars, options] = args as [Record<string, any>?, TranslateOptions?];
    return this.translate_(key, { ...vars, count }, options, count);
  }

  /** Selects the form for a position: "1st", "2nd", "3rd". */
  ordinal<Key extends OrdinalKey>(key: Key, count: number, ...args: OrdinalArgs<Key>): string {
    const [vars, options] = args as [Record<string, any>?, TranslateOptions?];
    return this.translate_(key, { ...vars, count }, options, count, true);
  }

  /** Checks whether `t()` has a message for the key, in `lang` or in the current language with its fallbacks. */
  exists(key: string, lang?: string): boolean {
    const sources = lang ? [{ bundle: this.bundles_[lang] }] : this.sources_();
    return sources.some(({ bundle }) => this.isUsable_(getPath(bundle, key)));
  }

  /**
   * Translates a message with tags such as `Read <link>the terms</link>` into
   * a tree, so that a UI framework can render the tags as components.
   */
  rich(
    key: string,
    vars?: Record<string, any>,
    count?: number,
    options?: Omit<MessageSelector, "count">
  ): RichNode[] {
    if (!TRANS) return turnedOff("trans");
    const found = this.lookup_(key, options?.context, count, options?.ordinal);
    if (!found) return [key];
    const values = count === undefined ? vars : { ...vars, count };
    return parseRich(
      this.render_(found, values && protectValues(values), { escapeParameter: false })
    );
  }

  /**
   * Translates an error of a request by its code: `errors.SLOT_TAKEN`. Without such a
   * message shows a general one, never the text from the server.
   */
  tError(error: unknown, vars?: Record<string, any>): string {
    if (!ERRORS) return turnedOff("tError");
    const { prefix = "errors", fallback = "unknown", getCode } = this.errors_;
    const info = getErrorInfo(error);
    const custom = getCode?.(error);
    const codes = custom ? [custom] : info.codes;
    const found = codes.find((code) => this.exists(`${prefix}.${code}`));
    // The general message hides the problem from users, but not from `onMissing`
    if (!found && codes.length) this.reportMissing_(`${prefix}.${codes[0]}`);
    return this.translate_(`${prefix}.${found ?? fallback}`, { ...info.details, ...vars });
  }

  /** Formats a number for the current language, with options or a name from `formats.number`. */
  n(value: number, format?: string | Intl.NumberFormatOptions): string {
    const options = this.resolveFormat_("number", format);
    return options?.style === "currency"
      ? this.currency(value, options)
      : formatNumber(value, this.intlLocale, options);
  }

  /** Formats a date for the current language, with options or a name from `formats.date`. */
  d(value: DateInput, format?: string | Intl.DateTimeFormatOptions): string {
    const options = this.resolveFormat_("date", format);
    return formatDate(value, this.intlLocale, { timeZone: this.defaultTimeZone_, ...options });
  }

  /** Formats an amount of money for the current language. */
  currency(value: number, options?: CurrencyOptions): string;
  currency(value: number, currency: string, options?: CurrencyOptions): string;
  currency(value: number, second?: string | CurrencyOptions, third?: CurrencyOptions): string {
    const options = typeof second === "object" ? second : third;
    const code = typeof second === "string" ? second : (options?.currency ?? this.defaultCurrency_);
    if (!code) throw new Error("No currency: pass it or set the `currency` option of swift-i18n");
    return formatCurrency(value, code, this.intlLocale, {
      // Everyone knows the symbol of the usual currency. Besides, browsers and Node.js
      // disagree about the long one ("грн" and "₴"), which breaks hydration.
      ...(code === this.defaultCurrency_ && { currencyDisplay: "narrowSymbol" }),
      ...options,
      currency: code,
    });
  }

  /** Compares strings by the alphabet of the current language, for `Array.prototype.sort()`. */
  compare(a: string, b: string, options?: Intl.CollatorOptions): number {
    return cached(Intl.Collator, this.intlLocale, options).compare(a, b);
  }

  /** Changes the time zone or the currency, for example when another company is opened. */
  setDefaults({ timeZone, currency }: { timeZone?: string; currency?: string }) {
    this.defaultTimeZone_ = timeZone ?? this.defaultTimeZone_;
    this.defaultCurrency_ = currency ?? this.defaultCurrency_;
    this.emit("messagesChanged");
  }

  private resolveFormat_<Kind extends "number" | "date">(
    kind: Kind,
    format?: string | NonNullable<Formats[Kind]>[string]
  ): NonNullable<Formats[Kind]>[string] | undefined {
    if (typeof format !== "string") return format;
    const named: Record<string, any> = {
      ...(kind === "date" && DATE_FORMATS),
      ...this.formats_[kind],
    };
    if (WARNINGS && !named[format]) this.warn_(`Unknown ${kind} format "${format}"`);
    return named[format];
  }

  private translate_(
    key: string,
    vars?: Record<string, any>,
    options?: TranslateOptions,
    count?: number,
    ordinal?: boolean
  ): string {
    const found = this.lookup_(key, options?.context, count, ordinal);
    return found ? this.render_(found, vars, options) : key;
  }

  private warn_(msg: string) {
    if (WARNINGS && this.warnOnMissing_ && isNew(this.warned_, msg)) {
      console.warn("[swift-i18n] " + msg);
    }
  }

  private isUsable_(value: unknown): value is string {
    return typeof value === "string" && (value !== "" || this.returnEmptyString_);
  }

  /** Where to look for messages: the current language, then its fallbacks. */
  private sources_(): { lang: string; bundle?: LocaleBundle }[] {
    return this.chain_(this.currentLang_).flatMap((lang) => {
      const bundle = this.bundles_[lang];
      const extra = bundle?.[FALLBACK] as { lang: string; messages: LocaleBundle } | undefined;
      const source = { lang, bundle };
      return extra ? [source, { lang: extra.lang, bundle: extra.messages }] : [source];
    });
  }

  /** Finds the best variant in the current language, then in its fallbacks. */
  private lookup_(
    key: string,
    context?: string,
    count?: number,
    ordinal?: boolean
  ): FoundMessage | undefined {
    let id = context ? `${key}@${context}` : key;
    if (count !== undefined) id += `/${count}/${ordinal}`;
    const known = this.found_.get(id);
    if (known) return known;

    const current = this.currentLang_;
    if (id === key) {
      // The usual case without everything that is below
      const message = getPath(this.bundles_[current], key);
      if (this.isUsable_(message)) return this.remember_(id, { message, lang: current, key });
    }
    for (const { lang, bundle } of this.sources_()) {
      for (const candidate of this.variants_(lang, key, context, count, ordinal)) {
        const message = getPath(bundle, candidate);
        if (!this.isUsable_(message)) continue;
        const found = { message, lang, key: candidate };
        if (lang !== current) {
          if (WARNINGS)
            this.warn_(`Fall back to translate the keypath '${candidate}' with '${lang}' locale.`);
          this.reportMissing_(key, lang);
        }
        return this.remember_(id, found);
      }
      if (count === undefined) this.warnAboutMissing_(key, lang, bundle);
    }
    if (WARNINGS && count !== undefined)
      this.warn_(`Missing plural key "${key}" in lang "${current}"`);
    this.reportMissing_(key);
    return undefined;
  }

  private remember_(id: string, found: FoundMessage): FoundMessage {
    if (this.found_.size > 5000) this.found_.clear();
    this.found_.set(id, found);
    return found;
  }

  /** Keys to try, the most specific first: `added@female_one`, `added@female`, `added_one`, `added`. */
  private variants_(
    lang: string,
    key: string,
    context?: string,
    count?: number,
    ordinal?: boolean
  ) {
    const names = context ? [`${key}@${context}`, key] : [key];
    if (count === undefined) return names;
    // Each language has its own plural forms, so the form is selected per language
    const form = this.selectPluralForm_(lang, count, ordinal); // 'one', 'other', 'few', ...
    return names.flatMap((name) =>
      // "place" is not a position, so ordinals do not fall back to the plain key.
      // "_zero" is for no items also in languages without such a plural form.
      ordinal
        ? [`${name}_ordinal_${form}`]
        : [...(count === 0 ? [`${name}_zero`] : []), `${name}_${form}`, name]
    );
  }

  private warnAboutMissing_(key: string, lang: string, bundle?: LocaleBundle) {
    if (!WARNINGS) return;
    const message = getPath(bundle, key);
    if (!bundle) this.warn_(`No bundle loaded for lang "${lang}"`);
    else if (message === undefined) this.warn_(`Missing key "${key}" in lang "${lang}"`);
    else if (message === "") this.warn_(`Key "${key}" is empty in lang "${lang}"`);
    else this.warn_(`Key "${key}" is not a string in lang "${lang}"`);
  }

  /** Calls `onMissing` once per key and language, because components render many times. */
  private reportMissing_(key: string, usedLang?: string) {
    const lang = this.currentLang_;
    const id = `${lang}/${key}`;
    // Before the first load every key is missing, which is not a mistake
    if (!this.onMissing_ || !this.bundles_[lang] || !isNew(this.reported_, id)) return;
    const missing: MissingMessage = { key, lang, usedLang };
    try {
      this.onMissing_(missing);
    } catch (err) {
      console.error(err); // a failed report must not break rendering
    }
  }

  private selectPluralForm_(lang: string, count: number, ordinal = false): string {
    const id = `${lang}/${ordinal}`;
    let rules = this.pluralRules_.get(id);
    if (!rules) {
      rules = new Intl.PluralRules(this.toIntl_(lang), {
        type: ordinal ? "ordinal" : "cardinal",
      });
      this.pluralRules_.set(id, rules);
    }
    return rules.select(count);
  }

  private render_(
    found: FoundMessage,
    vars?: Record<string, any>,
    options?: TranslateOptions
  ): string {
    // Links are resolved in the message itself, before any values are inserted,
    // so "@:key" or "{name}" inside a value always stays plain text.
    const parts = (found.parts ??= this.split_(found));
    const useEscape = options?.escapeParameter ?? this.escapeParameter_;
    if (!useEscape) return this.format_(parts, found, vars);
    if (!HTML) return turnedOff("html");
    const result = this.format_(parts, found, vars && escapeParams(vars));
    return typeof result === "string" ? sanitizeHtml(result) : result;
  }

  private split_({ message, key }: FoundMessage): string[] {
    // Most messages have neither links nor variables, and this check is much faster
    if (message.includes("@:")) message = this.expandLinks_(message, [key]);
    return message.includes("{") ? message.split(/\{([^{}]+)\}/) : [message];
  }

  /** Replaces linked keys (@:some.key) with their messages. */
  private expandLinks_(message: string, path: string[]): string {
    return message.replace(/@:(\w+(?:\.\w+)*)/g, (_, refKey: string) => {
      if (path.includes(refKey)) {
        if (WARNINGS) this.warn_(`Circular link: ${[...path, refKey].join(" -> ")}`);
        return refKey;
      }
      const linked = this.lookup_(refKey);
      return linked ? this.expandLinks_(linked.message, [...path, refKey]) : refKey;
    });
  }

  private format_(
    parts: string[],
    { lang, key }: FoundMessage,
    vars?: Record<string, any>
  ): string {
    const join = (toText: (name: string) => string) => {
      let text = parts[0];
      for (let i = 1; i < parts.length; i += 2) text += toText(parts[i]) + parts[i + 1];
      return text;
    };

    // --- ICU integration hook ---
    if (this.messageCompiler_) {
      try {
        const locale = this.toIntl_(lang);
        const id = `${lang}/${key}`;
        let fn = this.compiled_.get(id);
        if (!fn) {
          const template = join((name) => `{${name}}`);
          this.compiled_.set(id, (fn = this.messageCompiler_(template, { locale, key })));
        }
        return fn({ values: vars ?? {}, locale, key });
      } catch (err) {
        if (WARNINGS) this.warn_(`Formatter error for key "${key}": ${(err as Error).message}`);
      }
    }

    return join((name) => {
      if (!hasOwn(vars, name)) return `{${name}}`;
      const value = vars![name];
      // FSI and PDI keep the direction of a value inside it
      return this.isolate_ && typeof value === "string" ? `\u2068${value}\u2069` : String(value);
    });
  }
}
