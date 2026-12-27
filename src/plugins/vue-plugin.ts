import {
  computed,
  defineComponent,
  inject,
  reactive,
  readonly,
  type App,
  type PropType,
  type VNodeChild,
} from "vue";
import { SwiftI18n } from "../i18n.js";
import type { RichNode } from "../rich.js";
import type { BundlesMap, Options, OrdinalKey, PluralKey, TranslationKey } from "../types/index.js";

export const I18N_SYMBOL = Symbol("SwiftI18n");

declare module "vue" {
  interface ComponentCustomProperties {
    $t: SwiftI18n["t"];
    $plural: SwiftI18n["plural"];
    $ordinal: SwiftI18n["ordinal"];
    $exists: SwiftI18n["exists"];
    $n: SwiftI18n["n"];
    $d: SwiftI18n["d"];
    $currency: SwiftI18n["currency"];
    $changeLanguage: SwiftI18n["changeLanguage"];
  }
}

interface I18nReactiveState {
  readonly lang: string;
  readonly bundles: any;
}

interface I18nContext {
  i18n: SwiftI18n;
  state: I18nReactiveState;
}

type Translators = Pick<
  SwiftI18n,
  "t" | "plural" | "ordinal" | "exists" | "n" | "d" | "currency" | "rich"
>;

/** Functions that read the reactive state, so templates re-render when translations change. */
function createTranslators({ i18n, state }: I18nContext): Translators {
  const tracked = <Name extends keyof Translators>(name: Name) =>
    ((...args: unknown[]) => {
      void state.lang;
      void state.bundles;
      return (i18n[name] as (...args: unknown[]) => unknown)(...args);
    }) as Translators[Name];

  return {
    t: tracked("t"),
    plural: tracked("plural"),
    ordinal: tracked("ordinal"),
    exists: tracked("exists"),
    n: tracked("n"),
    d: tracked("d"),
    currency: tracked("currency"),
    rich: tracked("rich"),
  };
}

export function createVueI18n(i18n: SwiftI18n) {
  const state = reactive<{ lang: string; bundles: BundlesMap }>({
    lang: i18n.lang,
    bundles: i18n.allBundles,
  });

  const update = () => {
    state.lang = i18n.lang;
    // A new object, so that new messages of the same language also trigger an update
    state.bundles = { ...i18n.allBundles };
  };
  i18n.on("languageChanged", update);
  i18n.on("messagesChanged", update);

  return {
    i18n,
    install(app: App) {
      const context: I18nContext = { i18n, state: readonly(state) };
      app.provide(I18N_SYMBOL, context);

      const { t, plural, ordinal, exists, n, d, currency } = createTranslators(context);
      Object.assign(app.config.globalProperties, {
        $t: t,
        $plural: plural,
        $ordinal: ordinal,
        $exists: exists,
        $n: n,
        $d: d,
        $currency: currency,
        $changeLanguage: i18n.changeLanguage.bind(i18n),
      });
    },
  };
}

function useContext(): I18nContext {
  const context = inject<I18nContext>(I18N_SYMBOL);
  if (!context) {
    throw new Error("useI18n must be used within Vue app with createVueI18n");
  }
  return context;
}

export function useI18n() {
  const context = useContext();
  const { i18n, state } = context;
  const { t, plural, ordinal, exists, n, d, currency } = createTranslators(context);

  return {
    i18n,
    lang: computed(() => state.lang),
    t,
    plural,
    ordinal,
    exists,
    n,
    d,
    currency,
    changeLanguage: ((lang) => i18n.changeLanguage(lang)) as SwiftI18n["changeLanguage"],
    loadNamespace: ((...names) => i18n.loadNamespace(...names)) as SwiftI18n["loadNamespace"],
  };
}

/**
 * Renders a message with tags: `Read <link>the terms</link>`. Every tag is a slot
 * that receives the text inside the tag as the `content` component.
 */
export const Trans = /*#__PURE__*/ defineComponent({
  name: "Trans",
  props: {
    keypath: { type: String as PropType<TranslationKey | PluralKey | OrdinalKey>, required: true },
    vars: Object as PropType<Record<string, any>>,
    /** Selects the plural form, like `plural()`. */
    count: Number,
    /** Selects the form for a position, like `ordinal()`. */
    ordinal: Boolean,
    /** Selects a variant, like the `context` option of `t()`. */
    context: String,
  },
  setup(props, { slots }) {
    const { rich } = createTranslators(useContext());

    const render = (nodes: RichNode[]): VNodeChild[] =>
      nodes.map((node) => {
        if (typeof node === "string") return node;
        const slot = slots[node.tag];
        return slot ? slot({ content: () => render(node.children) }) : render(node.children);
      });

    return () => {
      const { keypath, vars, count, ordinal, context } = props;
      return render(rich(keypath, vars, count, { ordinal, context }));
    };
  },
});

export async function createSwiftI18n(options?: Options) {
  const i18n = new SwiftI18n(options);
  await i18n.init();
  return createVueI18n(i18n);
}
