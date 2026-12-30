import type { App } from "vue";
import { SwiftI18n } from "../i18n.js";
import { toIntlLocale } from "../locale.js";
import { detectRequestLanguage, serializeState } from "../server.js";
import type { I18nState, Options } from "../types/index.js";
import { createVueI18n } from "./vue-plugin.js";

const STATE_ID = "swift-i18n-state";

/** A language pack of Quasar, such as `quasar/lang/uk.js`. */
export interface QuasarLang {
  isoName: string;
}

export interface QuasarI18nOptions extends Omit<Options, "lang"> {
  supportedLangs: string[];
  /**
   * The language of the page, for example from its address. It is preferred to the saved one.
   * If it is `undefined` or not supported, the language is detected as usual.
   */
  lang?: string | ((context: QuasarBootContext) => string | undefined);
  /** Texts of Quasar components: `{ uk: () => import("quasar/lang/uk.js") }`. */
  quasarLangs?: Record<string, () => Promise<{ default: QuasarLang }>>;
}

/** The parameters of a boot file. */
export interface QuasarBootContext {
  app: App;
  ssrContext?: any;
}

function getHeader(request: any, name: string): string | undefined {
  // Express, Koa and Fastify have an object, Hono has the `Headers` of `fetch`
  const headers = request?.raw?.headers ?? request?.headers;
  return typeof headers?.get === "function" ? headers.get(name) : headers?.[name];
}

/** The state is a data block and not a script, so a Content Security Policy allows it. */
function takePageState(): I18nState | undefined {
  const element = document.getElementById(STATE_ID);
  element?.remove();
  return element ? JSON.parse(element.textContent!) : undefined;
}

/**
 * Connects swift-i18n in a boot file, in every mode of Quasar. With SSR each request
 * gets its own instance, and the browser continues with the language of the page.
 */
export async function setupQuasarI18n(
  context: QuasarBootContext,
  { quasarLangs = {}, lang: pageLang, ...options }: QuasarI18nOptions
): Promise<SwiftI18n> {
  const { app, ssrContext } = context;
  const { supportedLangs, defaultLang, languageAliases, storage } = options;
  // With another storage or without one the server cannot know the choice from a cookie
  const fromCookie = storage === undefined || typeof storage === "string";
  const wanted = typeof pageLang === "function" ? pageLang(context) : pageLang;
  const lang = supportedLangs.find((item) => item === wanted);
  const i18n = new SwiftI18n(
    ssrContext
      ? {
          ...options,
          lang:
            lang ??
            detectRequestLanguage({
              supportedLangs,
              defaultLang,
              languageAliases,
              cookie: fromCookie ? getHeader(ssrContext.req, "cookie") : null,
              cookieName: typeof storage === "string" ? storage : undefined,
              acceptLanguage: getHeader(ssrContext.req, "accept-language"),
            }),
        }
      : { ...options, lang, initialState: takePageState() }
  );

  const { $q } = app.config.globalProperties as { $q?: any };
  const updateQuasar = async (lang: string) => {
    const pack = await quasarLangs[lang]?.();
    // The language may have changed again while the pack was loading
    if (pack && lang === i18n.lang) $q?.lang.set(pack.default);
  };

  await i18n.init();
  await updateQuasar(i18n.lang);

  if (ssrContext) {
    // After rendering, so that namespaces loaded by the page are included
    ssrContext.onRendered(() => {
      const meta = ssrContext._meta;
      const state = serializeState(i18n.getState());
      meta.headTags += `<script type="application/json" id="${STATE_ID}">${state}</script>`;
      // The pack sets the attribute too, but there may be no pack for the language
      const attributes = [
        ...(options.htmlLang === false ? [] : [["lang", toIntlLocale(i18n.lang)]]),
        ...(options.htmlDir ? [["dir", i18n.dir]] : []),
      ];
      for (const [name, value] of attributes) {
        const others = (meta.htmlAttrs ?? "").replace(new RegExp(`(^|\\s)${name}=\\S+`), "");
        meta.htmlAttrs = `${others} ${name}="${value}"`.trim();
      }
    });
  } else {
    i18n.on("languageChanged", updateQuasar);
  }

  app.use(createVueI18n(i18n));
  return i18n;
}
