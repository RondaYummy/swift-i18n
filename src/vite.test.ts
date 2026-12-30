// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { build, createLogger, createServer, type InlineConfig, type ViteDevServer } from "vite";
import { SwiftI18n } from "./i18n.js";
import { detectLanguage } from "./language.js";
import { swiftI18n, type SwiftI18nPluginOptions } from "./vite.js";

// A real Vite server and real files
let root: string;
let logs: string[];
let server: ViteDevServer | undefined;

const write = (file: string, value: unknown) => {
  const content = typeof value === "string" ? value : JSON.stringify(value);
  writeFileSync(join(root, file), content);
};
/** File watchers merge changes that follow each other within milliseconds. */
const pause = () => new Promise((done) => setTimeout(done, 200));
const read = (file: string) => readFileSync(join(root, file), "utf8");

function getConfig(options: Partial<SwiftI18nPluginOptions> = {}) {
  const customLogger = createLogger();
  customLogger.info = () => {};
  customLogger.warn = customLogger.error = (message) => void logs.push(message);
  return {
    root,
    configFile: false as const,
    customLogger,
    plugins: [swiftI18n({ locales: "locales", ...options })],
  };
}

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), "swift-i18n-vite-")));
  logs = [];
  for (const dir of ["locales/en", "locales/uk", "src"])
    mkdirSync(join(root, dir), { recursive: true });
  write("tsconfig.json", {});
  write("locales/en.json", { hi: "Hello" });
  write("locales/uk.json", { hi: "Привіт" });
  write("locales/en/shop.json", { title: "Shop" });
  write("locales/uk/shop.json", { title: "Крамниця" });
  write("src/main.js", 'import { options } from "virtual:swift-i18n"; window.options = options;');
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  // Windows may still hold the files for a moment after the server is closed
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe("development server", { timeout: 15_000 }, () => {
  const send = vi.fn();
  const messagesOf = (type: string) =>
    send.mock.calls.map(([payload]) => payload).filter((payload) => payload?.type === type);

  async function start(options?: Partial<SwiftI18nPluginOptions>, config?: InlineConfig) {
    server = await createServer({
      ...getConfig(options),
      ...config,
      server: { middlewareMode: true, ws: false },
    });
    send.mockReset();
    vi.spyOn(server.ws, "send").mockImplementation(send);
    await server.pluginContainer.buildStart({});
    // The browser requests the modules, so Vite knows who imports the messages
    await server.transformRequest("/src/main.js");
    await server.transformRequest("virtual:swift-i18n");
    await server.transformRequest("/locales/uk.json");
    // Changes made before Vite watches the files would be lost
    await vi.waitFor(() => {
      const watched = server!.watcher.getWatched();
      expect(watched[join(root, "src")]).toContain("main.js");
      expect(watched[join(root, "locales")]).toContain("uk.json");
    }, 5000);
    return server;
  }

  it("provides languages and loaders", async () => {
    const { ssrLoadModule } = await start();
    const { options } = await ssrLoadModule("virtual:swift-i18n");
    expect(options.supportedLangs).toEqual(["en", "uk"]);
    expect(options.onCreate).toBeUndefined(); // requests on a server must not be collected
    const i18n = new SwiftI18n({ ...options, lang: "uk", namespaces: ["shop", "blog"] });
    await i18n.init();
    expect([i18n.t("hi"), i18n.t("shop.title")]).toEqual(["Привіт", "Крамниця"]);
  });

  it("sends changed messages to the browser instead of a reload", async () => {
    await start();
    write("locales/uk.json", { hi: "Вітаю" });
    await vi.waitFor(() => expect(messagesOf("custom")).toHaveLength(1), 5000);
    expect(messagesOf("custom")[0]).toEqual({
      type: "custom",
      event: "swift-i18n:update",
      data: { id: "uk", messages: { hi: "Вітаю" } },
    });
    expect(messagesOf("full-reload")).toEqual([]);
  });

  it("updates types and reports what is missing", async () => {
    await start();
    expect(read("src/swift-i18n.d.ts")).toContain('"hi": "Hello";');
    expect(logs).toEqual([]);
    write("locales/en.json", { hi: "Hello", bye: "Bye, {name}" });
    await vi.waitFor(() => expect(read("src/swift-i18n.d.ts")).toContain("Bye, {name}"), 5000);
    await vi.waitFor(() => expect(logs.join()).toContain("uk: missing: bye"));
    expect(read("src/swift-i18n.d.ts")).toContain('"shop": {');
  });

  it("shows broken JSON and recovers", async () => {
    await start();
    write("locales/uk.json", "{ broken");
    await vi.waitFor(() => expect(messagesOf("error")).toHaveLength(1), 5000);
    expect(messagesOf("error")[0].err.message).toContain("uk.json");
    await pause();
    write("locales/uk.json", { hi: "Знову" });
    await vi.waitFor(() => expect(messagesOf("custom")).toHaveLength(1), 5000);
  });

  it("reloads the page when a language is added", async () => {
    const { ssrLoadModule } = await start();
    write("locales/de.json", { hi: "Hallo" });
    await vi.waitFor(() => expect(messagesOf("full-reload")).toHaveLength(1), 5000);
    expect((await ssrLoadModule("virtual:swift-i18n")).options.supportedLangs).toContain("de");
    expect(logs.join()).toContain("de: missing: shop.title");
  });

  it("does not reload the page when styles depend on the messages, like with Tailwind", async () => {
    // Tailwind looks for class names in all files and tells Vite to watch them
    const scanner = {
      postcssPlugin: "scanner",
      Once: (_: unknown, { result }: any) => {
        for (const path of ["locales/uk.json", "locales/en.json", "src/swift-i18n.d.ts"]) {
          result.messages.push({ type: "dependency", plugin: "scanner", file: join(root, path) });
        }
      },
    };
    write("src/style.css", "p { color: red }");
    await start({}, { css: { postcss: { plugins: [scanner] } } });
    await server!.transformRequest("/src/style.css");

    write("locales/uk.json", { hi: "Вітаю" });
    await vi.waitFor(() => expect(messagesOf("custom")).toHaveLength(1), 5000);
    await vi.waitFor(() => expect(messagesOf("update")).toHaveLength(1), 5000);
    expect(messagesOf("update")[0].updates[0].path).toBe("/src/style.css");

    // The base language also changes the file with types
    write("locales/en.json", { hi: "Hello there" });
    await vi.waitFor(() => expect(messagesOf("custom")).toHaveLength(2), 5000);
    expect(read("src/swift-i18n.d.ts")).toContain("Hello there");
    await new Promise((done) => setTimeout(done, 500));
    expect(messagesOf("full-reload")).toEqual([]);
  });

  it("leaves files that the application imports itself to Vite", async () => {
    write("src/main.js", 'import uk from "../locales/uk.json"; console.log(uk);');
    await start();
    write("locales/uk.json", { hi: "Вітаю" });
    await vi.waitFor(() => expect(messagesOf("full-reload")).toHaveLength(1), 5000);
    expect(messagesOf("custom")).toEqual([]);
  });

  it("reloads such an application after an error, because of the overlay", async () => {
    write("src/main.js", 'import uk from "../locales/uk.json"; console.log(uk);');
    await start();
    write("locales/uk.json", "{ broken");
    await vi.waitFor(() => expect(messagesOf("error")).toHaveLength(1), 5000);
    await pause();
    write("locales/uk.json", { hi: "Вітаю" });
    await vi.waitFor(() => expect(messagesOf("full-reload").length).toBeGreaterThan(0), 5000);
  });

  it("shows an error in an added file", async () => {
    await start();
    write("locales/de.json", "{ broken");
    await vi.waitFor(() => expect(messagesOf("error")).toHaveLength(1), 5000);
    expect(messagesOf("error")[0].err.message).toContain("de.json");
    expect(messagesOf("full-reload")).toEqual([]);
  });

  it("ignores other files", async () => {
    write("src/other.js", "export const x = 1;");
    write("src/main.js", 'import { x } from "./other.js"; console.log(x);');
    await start();
    await server!.transformRequest("/src/other.js");
    write("locales/notes.txt", "x");
    await vi.waitFor(() =>
      expect(server!.watcher.getWatched()[join(root, "locales")]).toContain("notes.txt")
    );
    write("src/other.js", "export const x = 2;");
    await vi.waitFor(() => expect(messagesOf("full-reload")).toHaveLength(1), 5000);
    expect([...messagesOf("custom"), ...messagesOf("error")]).toEqual([]);
    expect(logs).toEqual([]);
  });

  it("reloads the page for a new language before the list of languages was requested", async () => {
    server = await createServer({
      ...getConfig({ types: false }),
      server: { middlewareMode: true, ws: false },
    });
    send.mockReset();
    vi.spyOn(server.ws, "send").mockImplementation(send);
    await vi.waitFor(
      () => expect(server!.watcher.getWatched()[join(root, "locales")]).toContain("uk.json"),
      5000
    );
    write("locales/de.json", { hi: "Hallo" });
    await vi.waitFor(() => expect(messagesOf("full-reload")).toHaveLength(1), 5000);
  });

  it("supports languages that consist only of namespaces", async () => {
    mkdirSync(join(root, "locales/de"));
    write("locales/de/shop.json", { title: "Laden" });
    const { ssrLoadModule } = await start({ types: false });
    const { options } = await ssrLoadModule("virtual:swift-i18n");
    const i18n = new SwiftI18n({ ...options, lang: "de", namespaces: ["shop"] });
    await i18n.init();
    expect([i18n.t("hi"), i18n.t("shop.title")]).toEqual(["Hello", "Laden"]);
  });

  it("starts with broken messages", async () => {
    write("locales/en.json", "{ broken");
    await start();
    expect(logs.join()).toContain("en.json");
  });
});

describe("build", () => {
  const run = (options?: Partial<SwiftI18nPluginOptions>) =>
    build({
      ...getConfig(options),
      build: { write: false, rollupOptions: { input: join(root, "src/main.js") } },
    }) as Promise<any>;

  it("puts every file into its own chunk without development code", async () => {
    const { output } = await run({ types: false });
    const code = output.map((chunk: any) => chunk.code).join("\n");
    expect(output).toHaveLength(5);
    expect(code).toContain("Крамниця");
    expect(code).not.toMatch(/swift-i18n:update|onCreate/);
    expect(() => read("src/swift-i18n.d.ts")).toThrow();
  });

  describe("with missing translations", () => {
    /** Builds the application, writes it to the disk and runs it in Node.js. */
    async function load() {
      write("src/main.js", 'export { options } from "virtual:swift-i18n";');
      const outDir = join(root, "out");
      await build({
        ...getConfig({ types: false }),
        build: {
          outDir,
          minify: false,
          modulePreload: false,
          rollupOptions: {
            input: join(root, "src/main.js"),
            preserveEntrySignatures: "strict",
            output: { entryFileNames: "main.mjs", chunkFileNames: "[name]-[hash].mjs" },
          },
        },
      });
      const { options } = await import(
        /* @vite-ignore */ pathToFileURL(join(outDir, "main.mjs")).href
      );
      return options;
    }

    it("takes them from the base language without loading it", async () => {
      write("locales/en.json", {
        hi: "Hello",
        only: { en: "Only {x}" },
        empty: "Filled",
        cats_one: "{count} cat",
        cats_other: "{count} cats",
        dogs_one: "{count} dog",
        dogs_other: "{count} dogs",
      });
      write("locales/uk.json", {
        hi: "Привіт",
        empty: "",
        cats_one: "{count} кіт",
        cats_few: "{count} коти",
        cats_many: "{count} котів",
        cats_other: "{count} кота",
        dogs_one: "{count} пес",
      });
      write("locales/en/shop.json", { title: "Shop", cart: "Cart" });
      write("locales/uk/shop.json", { title: "Крамниця" });
      write("locales/en/blog.json", { title: "Blog" });

      const options = await load();
      const loader = vi.fn(options.loader);
      const onMissing = vi.fn();
      const i18n = new SwiftI18n({
        ...options,
        loader,
        onMissing,
        warnOnMissing: false,
        lang: "uk",
        namespaces: ["shop"],
      });
      await i18n.init();
      await i18n.loadNamespace("blog"); // has no Ukrainian file at all
      expect(loader.mock.calls).toEqual([["uk"]]);

      const read = () => [
        i18n.t("hi"),
        i18n.t("only.en", { x: 1 }),
        i18n.t("empty"),
        i18n.plural("cats", 5),
        i18n.plural("dogs", 1),
        i18n.plural("dogs", 21),
        i18n.t("shop.title"),
        i18n.t("shop.cart"),
        i18n.t("blog.title"),
        i18n.t("nope"),
      ];
      const expected = [
        "Привіт",
        "Only 1",
        "Filled",
        "5 котів",
        "1 пес",
        "21 пес",
        "Крамниця",
        "Cart",
        "Blog",
        "nope",
      ];
      expect(read()).toEqual(expected);
      expect(i18n.plural("dogs", 5)).toBe("5 dogs"); // by the English rules
      expect([i18n.exists("only.en"), i18n.exists("only.en", "uk")]).toEqual([true, false]);
      expect(onMissing).toHaveBeenCalledWith({ key: "only.en", lang: "uk", usedLang: "en" });

      // The same messages without the plugin
      const plain = new SwiftI18n({
        ...options,
        warnOnMissing: false,
        lang: "uk",
        fallbackLang: "en",
        namespaces: ["shop", "blog"],
      });
      await plain.init();
      expect(plain.plural("dogs", 5)).toBe("5 dogs");

      // A server passes everything to the browser
      const client = new SwiftI18n({
        ...options,
        warnOnMissing: false,
        initialState: i18n.getState(),
      });
      expect([client.t("only.en", { x: 1 }), client.t("shop.cart")]).toEqual(["Only 1", "Cart"]);
    });

    it("adds nothing to complete languages", async () => {
      const { loader, fallbackLang } = await load();
      expect(fallbackLang).toBeUndefined();
      expect(await loader("uk")).toEqual({ hi: "Привіт" });
    });
  });

  describe("features", () => {
    /** Builds the library together with the application and runs the result. */
    async function buildLibrary(features?: SwiftI18nPluginOptions["features"], code = "") {
      const library = join(import.meta.dirname, "i18n.ts").replace(/\\/g, "/");
      write("src/main.js", `${code}\nexport { SwiftI18n } from ${JSON.stringify(library)};`);
      const outDir = join(root, `out-${Math.random()}`);
      await build({
        ...getConfig({ types: false, features }),
        build: {
          outDir,
          rollupOptions: {
            input: join(root, "src/main.js"),
            preserveEntrySignatures: "strict",
            output: { entryFileNames: "main.mjs" },
          },
        },
      });
      const file = join(outDir, "main.mjs");
      const { SwiftI18n: Built } = await import(/* @vite-ignore */ pathToFileURL(file).href);
      const i18n: SwiftI18n = new Built({
        defaultLang: "en",
        lang: "en",
        loader: async () => ({ hi: "Hi {name}", errors: { A: "Error A" } }),
      });
      await i18n.init();
      return { i18n, size: readFileSync(file).length };
    }
    const off = { html: false, trans: false, tError: false, warnings: false };

    it("are all included by default", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { i18n } = await buildLibrary();
      expect(i18n.t("hi", { name: "<b>" }, { escapeParameter: true })).toBe("Hi &lt;b&gt;");
      expect(i18n.tError("A")).toBe("Error A");
      expect(i18n.rich("hi")).toEqual(["Hi {name}"]);
      i18n.t("nope");
      expect(warn).toHaveBeenCalledWith('[swift-i18n] Missing key "nope" in lang "en"');
    });

    it("make the build smaller and fail when they are used anyway", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      warn.mockClear();
      const full = await buildLibrary({});
      const { i18n, size } = await buildLibrary(off);
      expect(size).toBeLessThan(full.size * 0.8);
      expect(i18n.t("hi", { name: "Al" })).toBe("Hi Al");
      expect(i18n.t("nope")).toBe("nope");
      expect(warn).not.toHaveBeenCalled();
      // Text that should be safe must not appear without escaping
      expect(() => i18n.t("hi", { name: "<b>" }, { escapeParameter: true })).toThrow("html");
      expect(() => i18n.tError("A")).toThrow("tError");
      expect(() => i18n.rich("hi")).toThrow("trans");
    });

    it.each([
      ["html", "t('a', {}, { escapeParameter: true });"],
      ["trans", 'import { Trans } from "swift-i18n/vue-plugin"; use(Trans);'],
      ["tError", "const { tError } = useI18n();"],
    ])("stop the build if the application needs %s", async (feature, code) => {
      await expect(buildLibrary(off, code)).rejects.toThrow(`"${feature}" is turned off`);
      if (feature !== "trans")
        await buildLibrary({ ...off, [feature]: true }, `() => { ${code} };`);
    });
  });

  describe("preload", () => {
    async function getPage(options: Partial<SwiftI18nPluginOptions>, config: InlineConfig = {}) {
      write("index.html", '<head></head><script type="module" src="/src/main.js"></script>');
      mkdirSync(join(root, "nested"), { recursive: true });
      write("nested/page.html", '<script type="module" src="/src/main.js"></script>');
      const input = [join(root, "index.html"), join(root, "nested/page.html")];
      const result: any = await build({
        ...getConfig({ types: false, ...options }),
        ...config,
        build: { write: false, rollupOptions: { input } },
      });
      const find = (name: string) => result.output.find((item: any) => item.fileName === name);
      const messages = (text: string) =>
        result.output.find((item: any) => item.code?.includes(text)).fileName;
      return { html: find("index.html").source, nested: find("nested/page.html").source, messages };
    }

    /** Runs the script of the page and returns what it preloads. */
    function run(html: string, language: string | string[], { cookie = "", stored = "" } = {}) {
      const { window } = new JSDOM("<head></head>", {
        url: "https://x.test/",
        runScripts: "outside-only",
      });
      const languages = typeof language === "string" ? undefined : language;
      Object.defineProperty(window.navigator, "languages", { value: languages });
      const first = languages ? languages[0] : language;
      Object.defineProperty(window.navigator, "language", { value: first });
      if (cookie) window.document.cookie = `swift_i18n_lang=${cookie}`;
      if (stored) window.localStorage.setItem("swift_i18n_lang", stored);
      detected = detectIn(window);
      window.eval(/<script>([\s\S]*?)<\/script>/.exec(html)![1]);
      return window.document.querySelector("link")?.getAttribute("href");
    }

    /** What the library itself chooses in the same browser. */
    let detected: string;
    let detectIn: (window: any) => string = () => "";
    const useDetection = (supported: string[], aliases?: Record<string, string>) => {
      detectIn = ({ document, navigator, localStorage }) => {
        vi.stubGlobal("document", document);
        vi.stubGlobal("navigator", navigator);
        vi.stubGlobal("localStorage", localStorage);
        const lang = detectLanguage(supported, "en", aliases);
        vi.unstubAllGlobals();
        return lang;
      };
    };

    it("chooses the same language as the library", async () => {
      const texts: Record<string, string> = {
        en: "Hello",
        uk: "Привіт",
        pt_BR: "Olá",
        "pt-PT": "Viva",
        "zh-Hant": "你好",
      };
      for (const lang of ["pt_BR", "pt-PT", "zh-Hant"])
        write(`locales/${lang}.json`, { hi: texts[lang] });
      const languageAliases = { ru: "uk", "en-IE": "pt-PT", xx: "yy" };
      const { html, messages } = await getPage({ preload: true, languageAliases });
      const plain = await getPage({ preload: true });
      const supported = ["en", "pt-PT", "pt_BR", "uk", "zh-Hant"];

      const cases: [string | string[], string, { cookie?: string; stored?: string }?][] = [
        [["de", "uk"], "uk"],
        [["de", "uk-UA", "en"], "uk"],
        [["ru", "en"], "uk"],
        [["ru-RU"], "uk"],
        [["en", "ru"], "en"],
        [["en-IE"], "pt-PT"],
        [["en-GB"], "en"],
        [["xx", "uk"], "uk"],
        [["PT-br"], "pt_BR"],
        [["pt"], "pt-PT"],
        [["zh-Hant-TW"], "zh-Hant"],
        [["zh-CN"], "zh-Hant"],
        [[], "en"],
        ["uk-UA", "uk"],
        [["en"], "uk", { stored: "uk" }],
        [["uk"], "uk", { cookie: "pt" }], // only full names are saved
        [["uk"], "en", { cookie: "ru", stored: "en" }],
      ];
      for (const [languages, expected, saved] of cases) {
        useDetection(supported, languageAliases);
        expect(run(html, languages, saved), `${languages}`).toBe(`/${messages(texts[expected])}`);
        expect(detected, `${languages}`).toBe(expected);
        useDetection(supported);
        const href = run(plain.html, languages, saved);
        expect(href, `${languages}`).toBe(`/${plain.messages(texts[detected])}`);
      }
    });

    it("passes the aliases to the application", async () => {
      write(
        "src/main.js",
        'import { options } from "virtual:swift-i18n"; window.options = options;'
      );
      const vite = await createServer({
        ...getConfig({ languageAliases: { ru: "uk" } }),
        server: { middlewareMode: true, watch: null },
        appType: "custom",
      });
      const { options } = await vite.ssrLoadModule("virtual:swift-i18n");
      await vite.close();
      expect(options.languageAliases).toEqual({ ru: "uk" });
    });

    it("loads the language of the user", async () => {
      write("locales/pt_BR.json", { hi: "Olá" });
      const { html, messages } = await getPage({ preload: true });
      const [en, uk, pt] = ["Hello", "Привіт", "Olá"].map((text) => `/${messages(text)}`);
      expect(run(html, "uk-UA")).toBe(uk);
      expect(run(html, "fr")).toBe(en);
      expect(run(html, "pt-BR")).toBe(pt);
      expect(run(html, "pt")).toBe(pt);
      expect(run(html, "en", { stored: "uk" })).toBe(uk);
      expect(run(html, "uk", { cookie: "en", stored: "uk" })).toBe(en);
      expect(run(html, "uk", { cookie: "zz" })).toBe(uk);
    });

    it("follows the script of a locale", async () => {
      write("locales/zh-CN.json", { hi: "简体" });
      write("locales/zh-TW.json", { hi: "繁體" });
      const { html, messages } = await getPage({ preload: true });
      const [simplified, traditional] = ["简体", "繁體"].map((text) => `/${messages(text)}`);
      for (const locale of ["zh-HK", "zh-Hant-HK", "zh-MO", "zh-Hant"]) {
        expect(run(html, locale), locale).toBe(traditional);
      }
      for (const locale of ["zh", "zh-SG", "zh-Hans-CN"]) {
        expect(run(html, locale), locale).toBe(simplified);
      }
    });

    it.each([
      ["another name", "app.lang", "uk"],
      ["no saved language", false, "en"],
    ] as const)("reads the saved language by `storageKey`: %s", async (_, storageKey, lang) => {
      const { html, messages } = await getPage({ preload: true, storageKey });
      const href = run(html, "en", { cookie: "uk", stored: "uk" });
      expect(href).toBe(`/${messages("Hello")}`);
      const name = storageKey || "swift_i18n_lang";
      const page = html.replace(
        "<head>",
        `<head><script>localStorage.setItem("${name}","uk")</script>`
      );
      const { window } = new JSDOM(page, { url: "https://x.test/", runScripts: "dangerously" });
      const preloaded = window.document.querySelector("link")?.getAttribute("href");
      expect(preloaded).toBe(`/${messages(lang === "uk" ? "Привіт" : "Hello")}`);
    });

    it("supports a base path", async () => {
      const cdn = await getPage({ preload: true }, { base: "https://cdn.test/app/" });
      expect(run(cdn.html, "uk")).toBe(`https://cdn.test/app/${cdn.messages("Привіт")}`);
      const relative = await getPage({ preload: true }, { base: "./" });
      expect(run(relative.html, "uk")).toBe(`./${relative.messages("Привіт")}`);
      expect(run(relative.nested, "uk")).toBe(`../${relative.messages("Привіт")}`);
    });

    it("is off by default and without messages of the base language", async () => {
      expect((await getPage({})).html).not.toContain('modulepreload"');
      write("src/main.js", "console.log(1)");
      expect((await getPage({ preload: true })).html).not.toContain("swift_i18n_lang");
    });
  });

  it("fails on incomplete translations only in strict mode", async () => {
    write("locales/uk.json", {});
    await run();
    expect(logs.join()).toContain("uk: missing: hi");
    await expect(run({ strict: true })).rejects.toThrow("uk: missing: hi");
    await expect(run({ base: "fr" })).rejects.toThrow('base language "fr"');
  });
});
