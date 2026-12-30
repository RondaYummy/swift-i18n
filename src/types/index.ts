import type { DayOfWeek } from "../calendar.js";
import type { SwiftI18n } from "../i18n.js";

/** Augment this interface with your messages to get type-safe keys and variables. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Translations {}

type Prev = [never, 0, 1, 2, 3, 4, 5];

/** Paths to all messages of a (nested) object: `common.hello`. */
export type NestedKeyOf<T, Depth extends number = 5> = [Depth] extends [never]
  ? never
  : {
      [K in keyof T & string]: T[K] extends string
        ? K
        : T[K] extends readonly unknown[]
          ? `${K}.${number}`
          : T[K] extends object
            ? `${K}.${NestedKeyOf<T[K], Prev[Depth]>}`
            : never;
    }[keyof T & string];

type IsUntyped = [keyof Translations] extends [never] ? true : false;

/**
 * Any string until `Translations` is augmented. Variants such as `added@female`
 * are selected with the `context` option and are not keys themselves.
 */
export type TranslationKey = IsUntyped extends true
  ? string
  : Exclude<NestedKeyOf<Translations>, `${string}@${string}`>;

export type PluralForm = "zero" | "one" | "two" | "few" | "many" | "other";

type StripPluralForm<K> = K extends `${infer Base}_zero`
  ? Base
  : K extends `${infer Base}_one`
    ? Base
    : K extends `${infer Base}_two`
      ? Base
      : K extends `${infer Base}_few`
        ? Base
        : K extends `${infer Base}_many`
          ? Base
          : K extends `${infer Base}_other`
            ? Base
            : K;

/** Keys for `plural()`: `common.items` for `common.items_one` and `common.items_other`. */
export type PluralKey = IsUntyped extends true
  ? string
  : Exclude<StripPluralForm<TranslationKey>, `${string}_ordinal`>;

type StripOrdinalForm<K> = K extends `${infer Base}_ordinal_${PluralForm}` ? Base : never;

/** Keys for `ordinal()`: `place` for `place_ordinal_one` and `place_ordinal_other`. */
export type OrdinalKey = IsUntyped extends true ? string : StripOrdinalForm<TranslationKey>;

type MessageAt<T, Path> = Path extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? MessageAt<T[Head], Rest>
    : never
  : Path extends keyof T
    ? T[Path]
    : never;

type Placeholders<Message> = Message extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Placeholders<Rest>
  : never;

/**
 * Names of the variables in a message, or `never` if they are not known: the
 * message is typed as `string`, links to another message or uses the ICU format.
 */
type VariableNames<Message> = [Message] extends [never]
  ? never
  : string extends Message
    ? never
    : [Extract<Message, `${string}@:${string}`>] extends [never]
      ? [Extract<Placeholders<Message>, `${string},${string}`>] extends [never]
        ? Placeholders<Message>
        : never
      : never;

export interface TranslateOptions {
  escapeParameter?: boolean;
  /** Selects a variant: `female` prefers `added@female` to `added`. */
  context?: string;
}

type Args<Names extends string> = [Names] extends [never]
  ? [vars?: Record<string, any>, options?: TranslateOptions]
  : [vars: { [Name in Names]: any } & Record<string, any>, options?: TranslateOptions];

export type TranslateArgs<Key> = Args<VariableNames<MessageAt<Translations, Key>>>;

export type PluralArgs<Key extends string> = Args<
  Exclude<
    VariableNames<MessageAt<Translations, Key> | MessageAt<Translations, `${Key}_${PluralForm}`>>,
    "count"
  >
>;

export type OrdinalArgs<Key extends string> = Args<
  Exclude<VariableNames<MessageAt<Translations, `${Key}_ordinal_${PluralForm}`>>, "count">
>;

export type TranslationSchema = {
  [key: string]: string | string[] | TranslationSchema;
};

export type LocaleBundle = TranslationSchema;

export type BundlesMap = Record<string, LocaleBundle>;

export type I18n = SwiftI18n;

/** One language, several in order of preference, or a list per language with an optional `default`. */
export type FallbackLang = string | string[] | Record<string, string | string[]>;

/** Named formats for `n(value, "name")` and `d(value, "name")`. */
export interface Formats {
  number?: Record<string, Intl.NumberFormatOptions>;
  date?: Record<string, Intl.DateTimeFormatOptions>;
}

/** Everything a browser needs to continue from a server-rendered page. */
export interface I18nState {
  lang: string;
  messages: BundlesMap;
  namespaces: string[];
  timeZone?: string;
  currency?: string;
}

export interface MissingMessage {
  key: string;
  /** The current language, which has no message for the key. */
  lang: string;
  /** The fallback language that was used, or `undefined` if the key itself is shown. */
  usedLang?: string;
}

/** A storage of the application for the chosen language. */
export interface LangStorage {
  get(): string | null | undefined;
  set(lang: string): void;
}

export interface Options {
  defaultLang: string;
  /** Sets the language explicitly, without detecting it. Use it for server-side rendering. */
  lang?: string;
  fallbackLang?: FallbackLang;
  supportedLangs?: string[];
  /**
   * Languages to show instead of those that are not supported: with `{ ru: "uk" }` a browser
   * that prefers `ru`, then `en` gets `uk`. Needs `supportedLangs`.
   */
  languageAliases?: Record<string, string>;
  /**
   * Locales for `Intl`, if they differ from the names of languages: `{ en: "en-GB" }`. They
   * affect plural forms, numbers, dates and sorting, but not files, `lang` and the cookie.
   */
  intlLocales?: Record<string, string>;
  /**
   * When to remember the language for the next visit: `always`, also when it was detected, or
   * only by `choice`, which means `changeLanguage()`. Default: `always`.
   */
  persist?: "always" | "choice";
  /**
   * Where to remember the language: a name for the cookie and the `localStorage` key
   * (default: `swift_i18n_lang`), your own storage, or `false` to not remember it.
   */
  storage?: false | string | LangStorage;
  /** Set `<html lang>` when the language changes. Default: `true`. */
  htmlLang?: boolean;
  /** Set `<html dir>` to `rtl` or `ltr` when the language changes. Default: `false`. */
  htmlDir?: boolean;
  /**
   * Surround text values with Unicode isolation marks, so that a phone number or a Latin
   * name does not reorder a right-to-left sentence. Not used with `messageCompiler`.
   */
  isolate?: boolean;
  escapeParameter?: boolean;
  warnOnMissing?: boolean;
  /** Called once for every key that is missing in the current language, for example to report it. */
  onMissing?: (missing: MissingMessage) => void;
  /** Return `""` for empty translations instead of treating them as missing. Default: `false`. */
  returnEmptyString?: boolean;
  loader?: (lang: string) => Promise<LocaleBundle>;
  /** Loads a part of the messages; `checkout` becomes available as `t("checkout.key")`. */
  namespaceLoader?: (lang: string, namespace: string) => Promise<LocaleBundle>;
  /** Namespaces to load together with the first language. */
  namespaces?: string[];
  /** The result of `getState()` from the server. */
  initialState?: I18nState;
  /** Time zone of all dates, such as `Europe/Kyiv`. Default: the one of the device or the server. */
  timeZone?: string;
  /** Currency for `currency(amount)`, such as `UAH`. */
  currency?: string;
  formats?: Formats;
  /** First day of the week, 0 is Sunday. Default: by the language. */
  firstDayOfWeek?: DayOfWeek;
  /** Where `tError()` finds its messages. */
  errors?: {
    /** Default: `errors`. */
    prefix?: string;
    /** Key of the general message inside the prefix. Default: `unknown`. */
    fallback?: string;
    /** Reads the code from an error that has an unusual shape. */
    getCode?: (error: any) => string | undefined;
  };
  messageCompiler?: MessageCompiler;
  /** @internal Connects the instance to the development server, see `swift-i18n/vite`. */
  onCreate?: (i18n: SwiftI18n) => void;
}

export interface ChangeLanguageOptions {
  /** `false` does not remember the language, for example if it comes from the user's account. */
  persist?: boolean;
}

export type MessageContext = {
  values?: Record<string, any>;
  locale?: string;
  key?: string;
};

export type CompileError = Error & { code?: string };

export type MessageFunction = (ctx: MessageContext) => string;

export type MessageCompiler = (
  message: string | unknown, // text or AST
  ctx: {
    locale: string;
    key: string;
    onError?: (err: CompileError) => void;
  }
) => MessageFunction;
