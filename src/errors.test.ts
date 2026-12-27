import { beforeEach, describe, expect, it, vi } from "vitest";
import { getErrorInfo } from "./errors.js";
import { SwiftI18n } from "./i18n.js";
import type { Options } from "./types/index.js";

describe("getErrorInfo", () => {
  it.each([
    [
      "an API error",
      { response: { status: 409, data: { error: { code: "SLOT_TAKEN" } } } },
      "SLOT_TAKEN 409",
    ],
    [
      "Axios",
      { code: "ERR_BAD_REQUEST", response: { status: 404, data: "<html>" } },
      "404 ERR_BAD_REQUEST",
    ],
    ["a network error", { code: "ERR_NETWORK", message: "Network Error" }, "ERR_NETWORK"],
    ["a wrapped response", { status: 400, data: { code: "BAD" } }, "BAD 400"],
    [
      "an API that repeats the status",
      { response: { status: 403, data: { statusCode: 403, error: "Forbidden" } } },
      "403",
    ],
    ["a plain error", { error: { code: 12 } }, "12"],
    ["a string", "SLOT_TAKEN", "SLOT_TAKEN"],
    ["a number", 500, "500"],
    ["Error", new Error("Secret text"), ""],
    ["nothing", undefined, ""],
    ["null", null, ""],
  ])("reads %s", (_, error, codes) => {
    expect(getErrorInfo(error).codes.join(" ")).toBe(codes);
  });

  it("finds details", () => {
    const details = { min: 3 };
    expect(getErrorInfo({ response: { data: { error: { code: "A", details } } } }).details).toBe(
      details
    );
    expect(getErrorInfo({ code: "A", details: ["x"] }).details).toBeUndefined();
  });
});

describe("tError", () => {
  const messages = {
    errors: {
      SLOT_TAKEN: "This time is taken",
      TOO_SHORT: "At least {min} characters for {field}",
      404: "Not found",
      unknown: "Something went wrong",
    },
    problems: { X: "Problem X", general: "General problem" },
  };
  const create = async (options: Partial<Options> = {}) => {
    const i18n = new SwiftI18n({
      defaultLang: "en",
      lang: "en",
      loader: async () => messages as any,
      ...options,
    });
    await i18n.init();
    return i18n;
  };
  const api = (code: string, details?: object) => ({
    response: { status: 400, data: { error: { code, details, message: "Secret text" } } },
  });

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("translates the code, then the status, and never shows the text of the server", async () => {
    const i18n = await create();
    expect(i18n.tError(api("SLOT_TAKEN"))).toBe("This time is taken");
    expect(i18n.tError({ response: { status: 404, data: {} } })).toBe("Not found");
    expect(i18n.tError(api("NEW_CODE"))).toBe("Something went wrong");
    expect(i18n.tError(new Error("Secret text"))).toBe("Something went wrong");
  });

  it("inserts details as plain text", async () => {
    const i18n = await create();
    const error = api("TOO_SHORT", { min: 3, field: "{min}" });
    expect(i18n.tError(error)).toBe("At least 3 characters for {min}");
    expect(i18n.tError(error, { field: "Name" })).toBe("At least 3 characters for Name");
  });

  it("reports codes without a message", async () => {
    const onMissing = vi.fn();
    const i18n = await create({ onMissing });
    i18n.tError(api("SLOT_TAKEN"));
    i18n.tError(new Error());
    expect(onMissing).not.toHaveBeenCalled();
    i18n.tError(api("NEW_CODE"));
    i18n.tError(api("NEW_CODE"));
    expect(onMissing.mock.calls).toEqual([
      [{ key: "errors.NEW_CODE", lang: "en", usedLang: undefined }],
    ]);
  });

  it("can be configured", async () => {
    const i18n = await create({
      errors: { prefix: "problems", fallback: "general", getCode: (error) => error?.reason },
    });
    expect(i18n.tError({ reason: "X", code: "Y" })).toBe("Problem X");
    expect(i18n.tError({ code: "Y" })).toBe("General problem");
  });
});
