import { beforeEach, describe, expect, it, vi } from "vitest";
import { SwiftI18n } from "./i18n.js";
import type { Options } from "./types/index.js";

const messages = {
  hi: "Hello",
  pay: "Pay {x}",
  two: "{x} and {y}",
  linked: "@:hi. See @:pay",
  missingLink: "See @:nope",
  loopA: "a @:loopB",
  loopB: "b @:loopA",
  bold: "<b>{x}</b>",
  link: '<a class="btn" href="{x}">go</a>',
  bareLink: "<a href={x}>go</a>",
  image: '<img src="{x}" alt="a > b">',
  handler: '<a href="/ok" onclick="run()" title="on=1">go</a>',
  style: '<p style="{x}">text</p>',
};

async function create(options: Partial<Options> = {}) {
  const i18n = new SwiftI18n({
    defaultLang: "en",
    supportedLangs: ["en"],
    loader: async () => messages,
    ...options,
  });
  await i18n.init("en");
  return i18n;
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("values are inserted as plain text", () => {
  it.each(["@:hi", "@:pay", "$& $1 $$", "{x}", "{y}"])("%s", async (x) => {
    const i18n = await create();
    expect(i18n.t("pay", { x })).toBe(`Pay ${x}`);
    expect(i18n.t("two", { x, y: "Y" })).toBe(`${x} and Y`);
    expect(i18n.t("linked", { x })).toBe(`Hello. See Pay ${x}`);
  });

  it("accepts any variable name and keeps unknown placeholders", async () => {
    const i18n = await create();
    expect(i18n.t("pay", { "x(": 1 })).toBe("Pay {x}");
  });
});

describe("linked messages", () => {
  it("stops at circular links", async () => {
    const i18n = await create();
    expect(i18n.t("loopA")).toBe("a b loopA");
    expect(console.warn).toHaveBeenCalledWith(
      "[swift-i18n] Circular link: loopA -> loopB -> loopA"
    );
  });

  it("shows the key of a missing link", async () => {
    expect((await create()).t("missingLink")).toBe("See nope");
  });
});

describe("escapeParameter", () => {
  /** Parses like a browser, so the checks do not depend on how the text is escaped. */
  const parse = (html: string) => {
    const el = document.createElement("div");
    el.innerHTML = html;
    return el;
  };

  it("escapes markup in strings, arrays and objects", async () => {
    const i18n = await create({ escapeParameter: true });
    const html = "<img src=x onerror=alert(1)>";
    for (const x of [html, [html], { toString: () => html }]) {
      const el = parse(i18n.t("bold", { x }));
      expect(el.querySelector("img")).toBeNull();
      expect(el.textContent).toBe(html);
    }
  });

  it.each([
    "javascript:alert(1)",
    " JaVaScRiPt:alert(1)",
    "java\tscript:alert(1)",
    "\u0001javascript:alert(1)",
    "vbscript:x",
    "data:text/html,<script>alert(1)</script>",
    "data:image/svg+xml,<svg onload=alert(1)>",
  ])("removes the script URL %j", async (x) => {
    const i18n = await create({ escapeParameter: true });
    for (const key of ["link", "bareLink"]) {
      const a = parse(i18n.t(key, { x })).querySelector("a")!;
      expect(a.protocol).not.toMatch(/script|data/);
      expect(a.textContent).toBe("go");
    }
  });

  it("removes script URLs written with entities in the message", async () => {
    const i18n = await create({
      loader: async () => ({ x: '<a href="java&#115;cript&colon;alert(1)">go</a>' }),
    });
    expect(i18n.t("x", undefined, { escapeParameter: true })).toBe("<a>go</a>");
  });

  it("survives entities that are not characters", async () => {
    const i18n = await create({
      escapeParameter: true,
      loader: async () => ({ x: '<a href="&#x110000;javascript:alert(1)">go</a>' }),
    });
    expect(i18n.t("x")).toBe("<a>go</a>");
  });

  it("does not let a value add attributes", async () => {
    const i18n = await create({ escapeParameter: true });
    for (const key of ["link", "bareLink"]) {
      const a = parse(i18n.t(key, { x: 'x" onclick="alert(1)' })).querySelector("a")!;
      expect(a.hasAttribute("onclick")).toBe(false);
    }
  });

  it("removes event handlers and script styles, keeps other attributes", async () => {
    const i18n = await create({ escapeParameter: true });
    expect(i18n.t("handler")).toBe('<a href="/ok" title="on=1">go</a>');
    expect(i18n.t("style", { x: "background:url(javascript:x)" })).toBe("<p>text</p>");
    expect(i18n.t("style", { x: "color:red" })).toBe('<p style="color:red">text</p>');
  });

  it("keeps safe URLs working", async () => {
    const i18n = await create({ escapeParameter: true });
    const url = "https://x.test/a?b=1&c=javascript:2";
    const a = parse(i18n.t("link", { x: url })).querySelector("a")!;
    expect(a.getAttribute("href")).toBe(url);
    expect(a.className).toBe("btn");
    const img = parse(i18n.t("image", { x: "data:image/png;base64,AA==" })).querySelector("img")!;
    expect(img.getAttribute("src")).toBe("data:image/png;base64,AA==");
    expect(img.alt).toBe("a > b");
  });

  it("also protects messages built by a custom compiler", async () => {
    const i18n = await create({
      escapeParameter: true,
      messageCompiler:
        (message) =>
        ({ values }) =>
          String(message).replace("{x}", () => String(values!.x)),
    });
    expect(i18n.t("bold", { x: ["<i>"] })).toBe("<b>&lt;i&gt;</b>");
    expect(i18n.t("link", { x: "javascript:alert(1)" })).toBe('<a class="btn">go</a>');
  });

  it("can be overridden per call and is off by default", async () => {
    expect((await create()).t("bold", { x: "<i>" })).toBe("<b><i></b>");
    const i18n = await create({ escapeParameter: true });
    expect(i18n.t("bold", { x: "<i>" }, { escapeParameter: false })).toBe("<b><i></b>");
  });
});
