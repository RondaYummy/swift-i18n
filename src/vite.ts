import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ErrorPayload, ModuleNode, Plugin, ResolvedConfig, ViteDevServer } from "vite";
import { LANG_KEY } from "./constants/index.js";
import { matchLanguage, normalizeLanguage } from "./locale.js";
import {
  compareLocales,
  findLanguages,
  findMissingMessages,
  generateTypes,
  parseMessages,
  readLocale,
  readLocales,
} from "./node/locales.js";

const toPosix = (path: string) => path.replace(/\\/g, "/");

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
  /**
   * Add a small inline script to the page that starts loading the language together with
   * the application. For applications without server-side rendering. Default: `false`.
   */
  preload?: boolean;
  /**
   * Languages to show instead of those that are not supported: `{ ru: "uk" }`. The plugin
   * passes them to the `preload` script and to `options` of `virtual:swift-i18n`.
   */
  languageAliases?: Record<string, string>;
  /**
   * The name under which the language is remembered, or `false` to not remember it. The
   * plugin passes it to the `preload` script and to `options` of `virtual:swift-i18n`.
   */
  storageKey?: string | false;
  /** Parts of the library to leave out of the build. All are on by default. */
  features?: {
    /** The `escapeParameter` option for messages that are rendered as HTML, 0.6 KB. */
    html?: boolean;
    /** The `<Trans>` component, 0.3 KB. */
    trans?: boolean;
    /** The `tError()` function, 0.2 KB. */
    tError?: boolean;
    /** Warnings in the console about missing messages, 0.2 KB. `onMissing` still works. */
    warnings?: boolean;
  };
}

/** What application code contains when it uses a part of the library. */
const FEATURE_USAGE = {
  html: /\bescapeParameter\b/,
  trans: /\bTrans\b[^;]*swift-i18n\/|\.rich\(/,
  tError: /\btError\b/,
};
/** `flags.js` of this package, or `flags.ts` in its own tests. */
const FLAGS_FILE = /^flags\.[jt]s$/;
const ownFolder = toPosix(realpathSync.native(fileURLToPath(new URL(".", import.meta.url))));

const VIRTUAL_ID = "virtual:swift-i18n";
const RESOLVED_ID = "\0" + VIRTUAL_ID;
/** `virtual:swift-i18n/uk` and `virtual:swift-i18n/uk/checkout` are messages in the build. */
const MESSAGES_PREFIX = `${RESOLVED_ID}/`;
const UPDATE_EVENT = "swift-i18n:update";

/** Locales that are matched by their script or an old name, which shortening cannot do. */
const SCRIPT_LOCALES =
  "zh-cn zh-sg zh-tw zh-hk zh-mo zh-hans zh-hant sr-latn sr-cyrl sr-me iw in no".split(" ");

/**
 * What `matchLanguage` finds for every locale that it can tell apart. The script of the page
 * shortens a locale until it is in the table: `uk-UA`, then `uk`.
 */
function getMatches(langs: string[], aliases: Record<string, string> = {}) {
  const known = [...langs, ...Object.keys(aliases)].map(normalizeLanguage);
  const locales = new Set([
    ...known,
    ...known.map((locale) => locale.split("-")[0]),
    ...SCRIPT_LOCALES,
  ]);
  return Object.fromEntries(
    [...locales].map((locale) => [locale, matchLanguage([locale], langs, aliases)])
  );
}

/**
 * Runs in the page, so it is plain old JavaScript. Chooses the language like `detectLanguage`:
 * `f` are the files of languages, `m` is the result of `getMatches`, `b` is the base language,
 * `k` is the name of the saved language, or an empty string.
 */
const preloadScript = (...args: [files: object, matches: object, base: string, key: string]) =>
  `(function(f,m,b,k){try{var c=k&&document.cookie.match(new RegExp("(?:^|; *)"+` +
  `k.replace(/[.*+?^$\{}()|[\\]\\\\]/g,"\\\\$&")+"=([^;]+)")),` +
  `u=f[c&&c[1]]||f[k&&localStorage.getItem(k)],n=navigator.languages,i=0,p,e;` +
  `n=n&&n.length?n:[navigator.language||""];` +
  `for(;!u&&i<n.length;i++)for(p=n[i].replace(/_/g,"-").toLowerCase().split("-");!u&&p.length;p.pop())` +
  `u=f[m[p.join("-")]];` +
  `e=document.createElement("link");e.rel="modulepreload";e.crossOrigin="";` +
  `e.href=u||f[b];document.head.appendChild(e)}catch(e){}})` +
  `(${args.map((arg) => JSON.stringify(arg).replace(/</g, "\\u003c")).join()})`;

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

  const isOn = (feature: keyof NonNullable<SwiftI18nPluginOptions["features"]>) =>
    options.features?.[feature] !== false;

  function isFlagsFile(id: string) {
    const file = id.replace(/[?#].*$/, "");
    if (!FLAGS_FILE.test(basename(file)) || !existsSync(file)) return false;
    return toPosix(realpathSync.native(dirname(file))) === ownFolder;
  }

  const readMessages = (id: string) => {
    const file = join(dir, `${id}.json`);
    return existsSync(file) ? parseMessages(readFileSync(file, "utf8"), file) : {};
  };

  /** Messages for the build. Those that are missing come along from the base language. */
  function loadMessages(id: string): string {
    const [lang, namespace] = id.split("/");
    const messages = readMessages(id);
    const missing = findMissingMessages(
      lang,
      messages,
      readMessages(namespace ? `${base}/${namespace}` : base)
    );
    const content = Object.keys(missing).length
      ? { ...messages, "@fallback": { lang: base, messages: missing } }
      : messages;
    // Browsers parse JSON faster than the same object in JavaScript
    return `export default JSON.parse(${JSON.stringify(JSON.stringify(content))})`;
  }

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
      return id === VIRTUAL_ID || id.startsWith(`${VIRTUAL_ID}/`) ? `\0${id}` : undefined;
    },

    load(id) {
      const isBuild = config.command === "build";
      if (id.startsWith(MESSAGES_PREFIX)) {
        const item = id.slice(MESSAGES_PREFIX.length);
        const [, ...namespace] = item.split("/");
        for (const name of [item, [base, ...namespace].join("/")]) {
          const file = join(dir, `${name}.json`);
          if (existsSync(file)) this.addWatchFile(file);
        }
        return loadMessages(item);
      }
      if (isBuild && options.features && isFlagsFile(id)) {
        return `export const HTML = ${isOn("html")}, TRANS = ${isOn("trans")};
export const ERRORS = ${isOn("tError")}, WARNINGS = ${isOn("warnings")};
export function turnedOff(feature) {
  throw new Error("swift-i18n: turned off: " + feature);
}`;
      }
      if (id !== RESOLVED_ID) return undefined;

      const langs = findLanguages(dir);
      const ids = new Set(listIds());
      if (isBuild) {
        // A language without a file still needs the messages of the base language
        const names = [...ids].filter((item) => item.split("/")[0] === base);
        for (const lang of langs) for (const name of names) ids.add(name.replace(base, lang));
      }
      const files = [...ids]
        .map((item) => {
          const path = isBuild ? `${VIRTUAL_ID}/${item}` : toPosix(join(dir, `${item}.json`));
          return `  ${JSON.stringify(item)}: () => import(${JSON.stringify(path)}),`;
        })
        .join("\n");

      const code = `const files = {\n${files}\n};
const load = async (id) => Object.prototype.hasOwnProperty.call(files, id) ? (await files[id]()).default : {};

export const options = {
  defaultLang: ${JSON.stringify(base)},
  fallbackLang: ${isBuild ? "undefined" : JSON.stringify(base)},
  supportedLangs: ${JSON.stringify(langs)},
  languageAliases: ${JSON.stringify(options.languageAliases)},
  storage: ${JSON.stringify(options.storageKey)},
  loader: load,
  namespaceLoader: (lang, namespace) => load(lang + "/" + namespace),
};
`;
      if (isBuild) return code;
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

    transform(code, id) {
      const file = toPosix(id);
      // The library itself is outside of node_modules when it is linked
      if (
        !options.features ||
        /\/node_modules\/|\0/.test(file) ||
        file.startsWith(`${ownFolder}/`)
      ) {
        return undefined;
      }
      for (const [feature, pattern] of Object.entries(FEATURE_USAGE)) {
        if (isOn(feature as keyof typeof FEATURE_USAGE) || !pattern.test(code)) continue;
        this.error(
          `[swift-i18n] "${feature}" is turned off in the features of the plugin, but this file uses it`
        );
      }
      return undefined;
    },

    transformIndexHtml: {
      order: "post",
      handler(_, { bundle, path }) {
        if (!options.preload || !bundle) return undefined;
        // With a relative base the address depends on the depth of the page
        const root = /^\.?\/?$/.test(config.base) && config.base !== "/";
        const prefix = root ? "../".repeat(path.split("/").length - 2) || "./" : config.base;
        const files: Record<string, string> = {};
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== "chunk" || !chunk.facadeModuleId?.startsWith(MESSAGES_PREFIX))
            continue;
          const id = chunk.facadeModuleId.slice(MESSAGES_PREFIX.length);
          if (!id.includes("/")) files[id] = prefix + chunk.fileName;
        }
        if (!files[base]) return undefined;
        const matches = getMatches(findLanguages(dir), options.languageAliases);
        const key = options.storageKey === false ? "" : (options.storageKey ?? LANG_KEY);
        const children = preloadScript(files, matches, base, key);
        return [{ tag: "script", children, injectTo: "head-prepend" }];
      },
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
