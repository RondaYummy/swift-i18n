import { toIntlLocale } from "./locale.js";

/** A date, a timestamp or a string: `2026-12-27T10:00:00Z` or a calendar date `2026-12-27`. */
export type DateInput = Date | number | string;

export interface CurrencyOptions extends Intl.NumberFormatOptions {
  /** The amount is in the smallest units: 50000 is 500.00 UAH, but 50000 JPY. */
  minor?: boolean;
}

const caches = new Map<unknown, Map<string, any>>();

/** Creating `Intl` objects is slow, and lists format hundreds of values with the same options. */
export function cached<T>(
  Type: { new (locale: string, options?: any): T },
  lang: string,
  options?: Record<string, any>
): T {
  let id = lang;
  for (const name in options) id += `,${name}:${options[name]}`;
  let cache = caches.get(Type);
  if (!cache) caches.set(Type, (cache = new Map()));
  let item: T | undefined = cache.get(id);
  if (!item) {
    if (cache.size >= 500) cache.clear();
    item = new Type(toIntlLocale(lang), options);
    cache.set(id, item);
  }
  return item;
}

/** A calendar date has no time, so it must not move to another day in any time zone. */
export const isCalendarDate = (value: DateInput): value is string =>
  typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value);

export function formatNumber(
  value: number,
  locale: string,
  options?: Intl.NumberFormatOptions
): string {
  return cached(Intl.NumberFormat, locale, options).format(value);
}

export function formatCurrency(
  value: number,
  currency: string,
  locale: string,
  { minor, ...options }: CurrencyOptions = {}
): string {
  const base = { style: "currency", currency } as const;
  if (minor) {
    const { maximumFractionDigits } = cached(Intl.NumberFormat, "en", base).resolvedOptions();
    value /= 10 ** maximumFractionDigits!;
  }
  return formatNumber(value, locale, { ...base, ...options });
}

export function formatUnit(
  value: number,
  unit: Intl.NumberFormatOptions["unit"],
  locale: string
): string {
  return formatNumber(value, locale, { style: "unit", unit });
}

export function formatDate(
  date: DateInput,
  locale: string,
  options?: Intl.DateTimeFormatOptions
): string {
  return cached(
    Intl.DateTimeFormat,
    locale,
    isCalendarDate(date) ? { ...options, timeZone: "UTC" } : options
  ).format(new Date(date));
}

export function formatRelativeTime(
  value: number,
  unit: Intl.RelativeTimeFormatUnit,
  locale: string,
  options?: Intl.RelativeTimeFormatOptions
): string {
  return cached(Intl.RelativeTimeFormat, locale, { numeric: "auto", ...options }).format(
    value,
    unit
  );
}

export function formatNumberingSystem(
  value: number,
  locale: string,
  numberingSystem: string
): string {
  return formatNumber(value, `${toIntlLocale(locale)}-u-nu-${numberingSystem}`);
}

export function formatList(
  items: string[],
  locale: string,
  options?: { style?: "long" | "short" | "narrow"; type?: "conjunction" | "disjunction" | "unit" }
): string {
  return cached(Intl.ListFormat, locale, {
    style: "long",
    type: "conjunction",
    ...options,
  }).format(items);
}
