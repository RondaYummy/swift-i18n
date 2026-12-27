// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { build, createLogger, createServer, type ViteDevServer } from "vite";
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
  rmSync(root, { recursive: true, force: true });
});

describe("development server", () => {
  const send = vi.fn();
  const messagesOf = (type: string) =>
    send.mock.calls.map(([payload]) => payload).filter((payload) => payload?.type === type);

  async function start(options?: Partial<SwiftI18nPluginOptions>) {
    server = await createServer({
      ...getConfig(options),
      server: { middlewareMode: true, ws: false },
    });
    send.mockReset();
    vi.spyOn(server.ws, "send").mockImplementation(send);
    await server.pluginContainer.buildStart({});
    // The browser requests the modules, so Vite knows who imports the messages
    await server.transformRequest("/src/main.js");
    await server.transformRequest("virtual:swift-i18n");
    await server.transformRequest("/locales/uk.json");
    await vi.waitFor(() =>
      expect(Object.keys(server!.watcher.getWatched()).length).toBeGreaterThan(2)
    );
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

  it("leaves files that the application imports itself to Vite", async () => {
    write("src/main.js", 'import uk from "../locales/uk.json"; console.log(uk);');
    await start();
    write("locales/uk.json", { hi: "Вітаю" });
    await vi.waitFor(() => expect(messagesOf("full-reload")).toHaveLength(1), 5000);
    expect(messagesOf("custom")).toEqual([]);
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
