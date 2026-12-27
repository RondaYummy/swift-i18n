// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { build, createLogger, createServer, type InlineConfig, type ViteDevServer } from "vite";
import { SwiftI18n } from "./i18n.js";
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
    write("src/other.js", "export const x = 2;");
    await vi.waitFor(() => expect(messagesOf("full-reload")).toHaveLength(1), 5000);
    expect([...messagesOf("custom"), ...messagesOf("error")]).toEqual([]);
    expect(logs).toEqual([]);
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

  it("fails on incomplete translations only in strict mode", async () => {
    write("locales/uk.json", {});
    await run();
    expect(logs.join()).toContain("uk: missing: hi");
    await expect(run({ strict: true })).rejects.toThrow("uk: missing: hi");
    await expect(run({ base: "fr" })).rejects.toThrow('base language "fr"');
  });
});
