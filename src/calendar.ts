import {
  cached,
  formatDate,
  formatRelativeTime,
  isCalendarDate,
  type DateInput,
} from "./formats.js";
import type { SwiftI18n } from "./i18n.js";
import { toIntlLocale } from "./locale.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** 0 is Sunday, 6 is Saturday, like in `Date.prototype.getDay()`. */
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type NameStyle = "long" | "short" | "narrow";

export interface RelativeOptions extends Intl.RelativeTimeFormatOptions {
  /** By default the unit is chosen by the distance. `day` always counts calendar days. */
  unit?: "second" | "minute" | "hour" | "day" | "week" | "month" | "year";
  /** Compare with this moment instead of the current one. */
  now?: DateInput;
  timeZone?: string;
}

/** Year, month and day that a clock on the wall shows in the time zone. */
function getCalendarDate(value: DateInput, timeZone?: string) {
  if (isCalendarDate(value)) timeZone = "UTC";
  const parts: Record<string, number> = {};
  const format = cached(Intl.DateTimeFormat, "en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
  for (const { type, value: text } of format.formatToParts(new Date(value))) {
    parts[type] = Number(text);
  }
  const { year, month, day } = parts;
  return { months: year * 12 + month, day, days: Date.UTC(year, month - 1, day) / DAY };
}

/** "today", "tomorrow", "in 5 minutes", "2 weeks ago". */
export function formatRelative(
  value: DateInput,
  locale: string,
  { unit, now = Date.now(), timeZone, ...options }: RelativeOptions = {}
): string {
  const distance = new Date(value).getTime() - new Date(now).getTime();
  const from = getCalendarDate(now, timeZone);
  const to = getCalendarDate(value, timeZone);
  const days = to.days - from.days;
  let months = to.months - from.months;
  // A month is complete only when the same day is reached
  if (months > 0 && to.day < from.day) months--;
  if (months < 0 && to.day > from.day) months++;

  if (!unit) {
    const isMoment = !isCalendarDate(value);
    if (isMoment && Math.abs(distance) < 45_000)
      return formatRelativeTime(0, "second", locale, options);
    if (isMoment && Math.abs(distance) < 59.5 * MINUTE) unit = "minute";
    else if (isMoment && !days) unit = "hour";
    else if (Math.abs(days) < 7) unit = "day";
    else if (!months) unit = "week";
    else if (Math.abs(months) < 12) unit = "month";
    else unit = "year";
  }

  const amounts = {
    second: Math.round(distance / 1000),
    minute: Math.round(distance / MINUTE) || Math.sign(distance),
    hour: Math.round(distance / HOUR),
    day: days,
    week: Math.trunc(days / 7),
    month: months,
    year: Math.trunc(months / 12),
  };
  // "+ 0" turns -0 into 0: "-0 minutes" would be in the past
  return formatRelativeTime(amounts[unit] + 0, unit, locale, options);
}

// Browsers without `getWeekInfo` need the data from CLDR
const SUNDAY =
  "AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW";
const SATURDAY = "AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY";

export function getFirstDayOfWeek(lang: string): DayOfWeek {
  const locale = new Intl.Locale(toIntlLocale(lang)) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  const info = locale.getWeekInfo?.() ?? locale.weekInfo;
  if (info) return (info.firstDay % 7) as DayOfWeek;
  const region = locale.maximize().region ?? "";
  return region && SUNDAY.includes(region) ? 0 : region && SATURDAY.includes(region) ? 6 : 1;
}

export interface Weekday {
  day: DayOfWeek;
  name: string;
}

/** Names of the days, starting with the first day of the week. */
export function getWeekdays(
  locale: string,
  style: NameStyle = "long",
  firstDay: DayOfWeek = getFirstDayOfWeek(locale)
): Weekday[] {
  return Array.from({ length: 7 }, (_, index) => {
    const day = ((firstDay + index) % 7) as DayOfWeek;
    // 1 January 2023 was a Sunday
    return { day, name: formatDate(`2023-01-0${day + 1}`, locale, { weekday: style }) };
  });
}

/** Names of the months from January to December. */
export function getMonths(locale: string, style: NameStyle = "long"): string[] {
  return Array.from({ length: 12 }, (_, index) =>
    formatDate(Date.UTC(2023, index, 1), locale, { month: style, timeZone: "UTC" })
  );
}

export interface Calendar {
  /** Describes a date from today's point of view: "tomorrow", "5 minutes ago". */
  relative(value: DateInput, options?: RelativeOptions): string;
  /** The first day of the week: 0 is Sunday, 1 is Monday. */
  firstDayOfWeek(): DayOfWeek;
  /** Names of the days, starting with the first day of the week. */
  weekdays(style?: NameStyle): Weekday[];
  /** Names of the months from January to December. */
  months(style?: NameStyle): string[];
}

/**
 * Calendar functions for the current language of the instance. They are not methods
 * of `SwiftI18n`, so applications that do not use them do not load them.
 */
export function createCalendar(i18n: SwiftI18n): Calendar {
  const firstDayOfWeek = () => i18n.firstDay ?? getFirstDayOfWeek(i18n.intlLocale);
  return {
    relative: (value, options) =>
      formatRelative(value, i18n.intlLocale, { timeZone: i18n.timeZone, ...options }),
    firstDayOfWeek,
    weekdays: (style) => getWeekdays(i18n.intlLocale, style, firstDayOfWeek()),
    months: (style) => getMonths(i18n.intlLocale, style),
  };
}
