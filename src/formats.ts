import { toIntlLocale } from "./locale.js";

export function formatNumber(
  value: number,
  locale: string,
  options?: Intl.NumberFormatOptions
): string {
  return new Intl.NumberFormat(toIntlLocale(locale), options).format(value);
}

export function formatCurrency(
  value: number,
  currency: string,
  locale: string,
  options?: Intl.NumberFormatOptions
): string {
  return new Intl.NumberFormat(toIntlLocale(locale), {
    style: "currency",
    currency,
    ...options,
  }).format(value);
}

export function formatUnit(
  value: number,
  unit: Intl.NumberFormatOptions["unit"],
  locale: string
): string {
  return new Intl.NumberFormat(toIntlLocale(locale), { style: "unit", unit }).format(value);
}

export function formatDate(
  date: Date | number,
  locale: string,
  options?: Intl.DateTimeFormatOptions
): string {
  return new Intl.DateTimeFormat(toIntlLocale(locale), options).format(new Date(date));
}

export function formatRelativeTime(
  value: number,
  unit: Intl.RelativeTimeFormatUnit,
  locale: string
): string {
  return new Intl.RelativeTimeFormat(toIntlLocale(locale), { numeric: "auto" }).format(value, unit);
}

export function formatNumberingSystem(
  value: number,
  locale: string,
  numberingSystem: string
): string {
  return new Intl.NumberFormat(`${toIntlLocale(locale)}-u-nu-${numberingSystem}`).format(value);
}

export function formatList(
  items: string[],
  locale: string,
  options?: { style?: "long" | "short" | "narrow"; type?: "conjunction" | "disjunction" | "unit" }
): string {
  return new Intl.ListFormat(toIntlLocale(locale), {
    style: "long",
    type: "conjunction",
    ...options,
  }).format(items);
}
