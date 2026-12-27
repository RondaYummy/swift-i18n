import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatRelative,
  getFirstDayOfWeek,
  getMonths,
  getWeekdays,
  type RelativeOptions,
} from "./calendar.js";
import { formatCurrency, formatDate } from "./formats.js";

describe("formatRelative", () => {
  const now = "2026-12-27T10:00:00Z"; // noon in Kyiv
  const relative = (value: string | number | Date, options: RelativeOptions = {}, lang = "en") =>
    formatRelative(value, lang, { now, timeZone: "Europe/Kyiv", ...options });

  it.each([
    ["2026-12-27T10:00:20Z", "now"],
    ["2026-12-27T09:59:10Z", "1 minute ago"],
    ["2026-12-27T10:05:00Z", "in 5 minutes"],
    ["2026-12-27T13:00:00Z", "in 3 hours"],
    ["2026-12-27T21:59:00Z", "in 12 hours"],
    ["2026-12-27T22:00:00Z", "tomorrow"], // midnight in Kyiv, still the 27th in London
    ["2026-12-26T21:59:00Z", "yesterday"],
    ["2026-12-25T10:00:00Z", "2 days ago"],
    ["2027-01-02T10:00:00Z", "in 6 days"],
    ["2027-01-03T10:00:00Z", "next week"],
    ["2027-01-26T10:00:00Z", "in 4 weeks"],
    ["2027-01-27T10:00:00Z", "next month"],
    ["2026-09-28T10:00:00Z", "2 months ago"],
    ["2027-12-26T10:00:00Z", "in 11 months"],
    ["2024-12-27T10:00:00Z", "2 years ago"],
  ])("%s -> %s", (value, expected) => {
    expect(relative(value)).toBe(expected);
    expect(relative(new Date(value).getTime())).toBe(expected);
  });

  it("does not jump to yesterday right after midnight", () => {
    const options = { now: "2026-12-27T22:05:00Z" };
    expect(relative("2026-12-27T21:55:00Z", options)).toBe("10 minutes ago");
    expect(relative("2026-12-27T20:00:00Z", options)).toBe("yesterday");
  });

  it("understands calendar dates in every time zone", () => {
    for (const timeZone of ["America/New_York", "Europe/Kyiv", "Pacific/Auckland"]) {
      const options = { timeZone, now: "2026-12-27T12:00:00Z" };
      const today = timeZone === "Pacific/Auckland" ? "2026-12-28" : "2026-12-27";
      expect(relative(today, options)).toBe("today");
    }
    expect(relative("2026-12-28")).toBe("tomorrow");
  });

  it("supports a fixed unit and Intl options", () => {
    expect(relative("2026-12-27T07:00:00Z", { unit: "day" })).toBe("today");
    expect(relative("2027-01-10", { unit: "day" })).toBe("in 14 days");
    expect(relative("2026-12-27T10:00:40Z", { unit: "second" })).toBe("in 40 seconds");
    expect(relative("2026-12-27T10:00:10Z", { unit: "minute" })).toBe("in 1 minute");
    expect(relative("2026-12-27T09:59:50Z", { unit: "minute" })).toBe("1 minute ago");
    expect(relative("2026-12-25", { numeric: "always" })).toBe("2 days ago");
    expect(relative("2026-12-25", {}, "uk")).toBe("позавчора");
    expect(relative("2026-12-25", { numeric: "always" }, "uk")).toBe("2 дні тому");
  });

  it("uses the current moment by default", () => {
    vi.useFakeTimers({ now: new Date("2026-12-27T10:00:00Z") });
    expect(formatRelative("2026-12-27T10:30:00Z", "en")).toBe("in 30 minutes");
    vi.useRealTimers();
  });
});

describe("names of days and months", () => {
  it("start with the first day of the week", () => {
    const names = (lang: string, ...rest: any[]) =>
      getWeekdays(lang, "short", ...rest).map(({ day, name }) => `${day} ${name}`);
    expect(names("uk")).toEqual(["1 пн", "2 вт", "3 ср", "4 чт", "5 пт", "6 сб", "0 нд"]);
    expect(names("en_US")[0]).toBe("0 Sun");
    expect(names("en", 6)[0]).toBe("6 Sat");
    expect(getWeekdays("en")[1]).toEqual({ day: 1, name: "Monday" });
  });

  it("lists months in the form for headings", () => {
    expect(getMonths("uk")[0]).toBe("січень");
    expect(getMonths("en", "short")).toHaveLength(12);
    expect(getMonths("en", "short")[11]).toBe("Dec");
  });
});

describe("getFirstDayOfWeek", () => {
  const prototype = Intl.Locale.prototype as any;
  const original = Object.getOwnPropertyDescriptor(prototype, "getWeekInfo");
  const langs = ["uk", "en", "en-GB", "pt_BR", "ar-EG", "de", "xx"];
  const expected = [1, 0, 1, 0, 6, 1, 1];

  beforeEach(() => {
    delete prototype.getWeekInfo;
    delete prototype.weekInfo;
  });
  afterEach(() => {
    if (original) Object.defineProperty(prototype, "getWeekInfo", original);
    delete prototype.weekInfo;
  });

  it("uses the browser when it knows", () => {
    prototype.getWeekInfo = () => ({ firstDay: 7 });
    expect(getFirstDayOfWeek("uk")).toBe(0);
    delete prototype.getWeekInfo;
    Object.defineProperty(prototype, "weekInfo", { value: { firstDay: 6 }, configurable: true });
    expect(getFirstDayOfWeek("uk")).toBe(6);
  });

  it("has its own data for other browsers", () => {
    expect(langs.map(getFirstDayOfWeek)).toEqual(expected);
  });

  it("agrees with the platform", () => {
    if (!original) return;
    Object.defineProperty(prototype, "getWeekInfo", original);
    expect(langs.map(getFirstDayOfWeek)).toEqual(expected);
  });
});

describe("formats", () => {
  it("converts the smallest units by the rules of the currency", () => {
    expect(formatCurrency(50000, "USD", "en", { minor: true })).toBe("$500.00");
    expect(formatCurrency(50000, "JPY", "en", { minor: true })).toBe("¥50,000");
    expect(formatCurrency(-1, "USD", "en", { minor: true })).toBe("-$0.01");
    expect(formatCurrency(50000, "USD", "en", { minor: true, maximumFractionDigits: 0 })).toBe(
      "$500"
    );
  });

  it("does not move calendar dates to another day", () => {
    const options = { timeZone: "America/New_York", dateStyle: "long" } as const;
    expect(formatDate("2026-12-27", "en", options)).toBe("December 27, 2026");
    expect(formatDate("2026-12-27T00:00:00Z", "en", options)).toBe("December 26, 2026");
  });

  it("stays correct when the cache is full", () => {
    for (let index = 0; index < 600; index++) {
      formatCurrency(1, "USD", "en", {
        minimumIntegerDigits: (index % 20) + 1,
        minimumFractionDigits: 0,
        maximumFractionDigits: Math.floor(index / 20) % 20,
        currencySign: index < 400 ? "standard" : "accounting",
      });
    }
    expect(formatCurrency(1, "USD", "en")).toBe("$1.00");
  });
});
