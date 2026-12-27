import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import type { ErrorPayload, ModuleNode, Plugin, ResolvedConfig, ViteDevServer } from "vite";
import {
  compareLocales,
  findLanguages,
  generateTypes,
  parseMessages,
  readLocale,
  readLocales,
} from "./node/locales.js";

export interface SwiftI18nPluginOptions {
  /** The folder with `en.json` or `en/checkout.json`. */
  locales: string;
  /** The language that all the others are compared with. Default: `en`. */
  base?: string;
  /**
   * Where to write the types, or `false` to not generate them.
   * Default: `src/swift-i18n.d.ts` if the project has a `tsconfig.json`.
   */
  types?: string | false;
  /** Fail the build if translations are incomplete. Default: `false`. */
  strict?: boolean;
}

const VIRTUAL_ID = "virtual:swift-i18n";
const RESOLVED_ID = "\0" + VIRTUAL_ID;
const UPDATE_EVENT = "swift-i18n:update";

const toPosix = (path: string) => path.replace(/\\/g, "/");

/** Keeps types up to date, reports missing messages and updates them without a page reload. */
export function swiftI18n(options: SwiftI18nPluginOptions): Plugin {
  const base = options.base ?? "en";
  let config: ResolvedConfig;
  let dir: string;
  let typesFile: string | undefined;
  let hasError = false;

  /** `en` for `en.json`, `en/checkout` for a namespace, `undefined` for other files. */
  const getId = (file: string) => {
    const path = toPosix(relative(dir, resolve(file)));
    return /^(?!\.\.\/)[^/]+(\/[^/]+)?\.json$/.test(path) ? path.slice(0, -5) : undefined;
  };

  const listIds = () =>
    findLanguages(dir).flatMap((lang) => {
      const namespaces = existsSync(join(dir, lang)) ? findLanguages(join(dir, lang)) : [];
      return [
        ...(existsSync(join(dir, `${lang}.json`)) ? [lang] : []),
        ...namespaces
          .filter((name) => existsSync(join(dir, lang, `${name}.json`)))
          .map((name) => `${lang}/${name}`),
      ];
    });

  function writeTypes() {
    if (!typesFile) return;
    const content = `/// <reference types="swift-i18n/client" />\n${generateTypes(readLocale(join(dir, base)))}`;
    // Writing the same content would restart type checkers for nothing
    if (existsSync(typesFile) && readFileSync(typesFile, "utf8") === content) return;
    mkdirSync(dirname(typesFile), { recursive: true });
    writeFileSync(typesFile, content);
  }

  /** Problems of one language, or of all if the base language is given. */
  function findProblems(lang = base): string[] {
    const locales = readLocales(dir);
    const messages = locales.get(base);
    if (!messages) throw new Error(`No messages for the base language "${base}" in ${dir}`);
    return [...locales]
      .filter(([item]) => lang === base || item === lang)
      .flatMap(([item, current]) =>
        compareLocales(item, current, messages).map((problem) => `${item}: ${problem}`)
      );
  }

  function report(problems: string[]) {
    if (!problems.length) return;
    const list = problems.map((problem) => `  ${problem}`).join("\n");
    config.logger.warn(`[swift-i18n] Translations are incomplete:\n${list}`, { timestamp: true });
  }

  function showError(server: ViteDevServer, err: unknown, file?: string) {
    hasError = true;
    const { message } = err as Error;
    config.logger.error(`[swift-i18n] ${message}`, { timestamp: true });
    const payload: ErrorPayload = {
      type: "error",
      err: { message, stack: "", id: file, plugin: "swift-i18n" },
    };
    server.ws.send(payload);
  }

  return {
    name: "swift-i18n",

    configResolved(resolved) {
      config = resolved;
      dir = resolve(config.root, options.locales);
      const defaultTypes = existsSync(join(config.root, "tsconfig.json")) && "src/swift-i18n.d.ts";
      const types = options.types ?? defaultTypes;
      typesFile = types ? resolve(config.root, types) : undefined;
    },

    buildStart() {
      let problems: string[];
      try {
        writeTypes();
        problems = findProblems();
      } catch (err) {
        if (config.command === "build") throw err;
        // The development server should survive a mistake that is about to be fixed
        config.logger.error(`[swift-i18n] ${(err as Error).message}`, { timestamp: true });
        return;
      }
      if (problems.length && options.strict && config.command === "build") {
        this.error(`Translations are incomplete:\n${problems.join("\n")}`);
      }
      report(problems);
    },

    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },

    load(id) {
      if (id !== RESOLVED_ID) return undefined;
      const files = listIds()
        .map((item) => {
          const path = JSON.stringify(toPosix(join(dir, `${item}.json`)));
          return `  ${JSON.stringify(item)}: () => import(${path}),`;
        })
        .join("\n");

      const code = `const files = {\n${files}\n};
const load = async (id) => files[id] ? (await files[id]()).default : {};

export const options = {
  defaultLang: ${JSON.stringify(base)},
  fallbackLang: ${JSON.stringify(base)},
  supportedLangs: ${JSON.stringify(findLanguages(dir))},
  loader: load,
  namespaceLoader: (lang, namespace) => load(lang + "/" + namespace),
};
`;
      if (config.command === "build") return code;
      // Instances receive new messages directly; later requests must not get the old module
      return `${code}
if (import.meta.hot && typeof document !== "undefined") {
  const instances = new Set();
  options.onCreate = (i18n) => instances.add(i18n);
  import.meta.hot.on(${JSON.stringify(UPDATE_EVENT)}, ({ id, messages }) => {
    document.querySelector("vite-error-overlay")?.close?.();
    files[id] = async () => ({ default: messages });
    const [lang, namespace] = id.split("/");
    for (const i18n of instances) {
      const bundle = i18n.allBundles[lang];
      if (bundle && (!namespace || namespace in bundle)) i18n.setMessages(lang, messages, namespace);
    }
  });
}
`;
    },

    configureServer(server) {
      server.watcher.add(dir);
      // The list of languages is a part of the virtual module
      const onListChange = (file: string) => {
        if (!getId(file)) return;
        const module = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (module) server.moduleGraph.invalidateModule(module);
        try {
          writeTypes();
          report(findProblems());
        } catch (err) {
          showError(server, err, file);
          return;
        }
        server.ws.send({ type: "full-reload" });
      };
      server.watcher.on("add", onListChange);
      server.watcher.on("unlink", onListChange);
    },

    async handleHotUpdate({ file, modules, read, server }) {
      // Tailwind watches the generated types too, and old versions of Vite would reload the page
      if (resolve(file) === typesFile) return [];
      const id = getId(file);
      if (!id) return undefined;

      let messages;
      try {
        messages = parseMessages(await read(), basename(file));
        writeTypes();
        report(findProblems(id.split("/")[0]));
      } catch (err) {
        showError(server, err, file);
        return [];
      }

      const importersOf = (items: ModuleNode[]) => items.flatMap((item) => [...item.importers]);
      // Modules without an id are not imported. These are files that styles depend on:
      // Tailwind looks for class names everywhere. They need new styles, not a reload.
      const styles = importersOf(modules.filter((module) => !module.id));

      // Other code imports the file itself, so only Vite can update it
      const importers = importersOf(modules.filter((module) => module.id));
      if (importers.some((module) => module.id !== RESOLVED_ID)) {
        // A page with an error overlay needs a reload anyway
        if (hasError) server.ws.send({ type: "full-reload" });
        hasError = false;
        return undefined;
      }
      hasError = false;
      server.ws.send({ type: "custom", event: UPDATE_EVENT, data: { id, messages } });
      return styles;
    },
  };
}

export default swiftI18n;
