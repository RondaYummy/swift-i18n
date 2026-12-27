import { reactive, readonly, inject, App, computed } from "vue";
import { SwiftI18n } from "../i18n.js";
import { Options } from "../types/index.js";

export const I18N_SYMBOL = Symbol("SwiftI18n");

declare module "@vue/runtime-core" {
  interface ComponentCustomProperties {
    $t: SwiftI18n["t"];
    $plural: SwiftI18n["plural"];
    $changeLanguage: SwiftI18n["changeLanguage"];
  }
}

interface I18nState {
  lang: string;
  bundles: any;
}

/** `t` and `plural` that read the reactive state, so templates re-render on language change. */
function createTranslators(i18n: SwiftI18n, state: I18nState) {
  const track = () => {
    void state.lang;
    void state.bundles;
  };

  const t: SwiftI18n["t"] = (key, vars, options) => {
    track();
    return i18n.t(key, vars, options);
  };
  const plural: SwiftI18n["plural"] = (baseKey, count, vars) => {
    track();
    return i18n.plural(baseKey, count, vars);
  };

  return { t, plural };
}

export function createVueI18n(i18n: SwiftI18n) {
  const state = reactive({
    lang: i18n.lang,
    bundles: i18n.allBundles,
  });

  i18n.on("languageChanged", (newLang: string) => {
    state.lang = newLang;
    // A new object, so that reloading the current language also triggers an update
    state.bundles = { ...i18n.allBundles };
  });

  return {
    install(app: App) {
      app.provide(I18N_SYMBOL, { i18n, state: readonly(state) });

      // Add to global properties ($t etc.)
      const { t, plural } = createTranslators(i18n, state);
      app.config.globalProperties.$t = t;
      app.config.globalProperties.$plural = plural;
      app.config.globalProperties.$changeLanguage =
        i18n.changeLanguage.bind(i18n);
    },
  };
}

export function useI18n() {
  const ctx = inject<{
    i18n: SwiftI18n;
    state: I18nState;
  }>(I18N_SYMBOL);
  if (!ctx)
    throw new Error("useI18n must be used within Vue app with createVueI18n");

  const lang = computed(() => ctx.state.lang);

  return {
    lang,
    ...createTranslators(ctx.i18n, ctx.state),
    changeLanguage: ctx.i18n.changeLanguage.bind(ctx.i18n),
  };
}

export async function createSwiftI18n(options?: Options) {
  const i18n = new SwiftI18n(options);
  await i18n.init();
  return createVueI18n(i18n);
}
