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
import { createCalendar, type Calendar } from "../calendar.js";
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
    $tError: SwiftI18n["tError"];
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

const TRACKED = [
  "t",
  "plural",
  "ordinal",
  "exists",
  "tError",
  "n",
  "d",
  "currency",
  "compare",
  "rich",
] as const;

type Translators = Pick<SwiftI18n, (typeof TRACKED)[number]>;

/** Functions that read the reactive state, so templates re-render when translations change. */
function track<Name extends string>(
  { state }: I18nContext,
  source: Record<Name, any>,
  names: readonly Name[]
) {
  const tracked = names.map((name) => [
    name,
    (...args: unknown[]) => {
      void state.lang;
      void state.bundles;
      return source[name](...args);
    },
  ]);
  return Object.fromEntries(tracked);
}

const createTranslators = (context: I18nContext): Translators =>
  track(context, context.i18n, TRACKED);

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
  // A listener is added once, however many times this is called
  const subscribe = () => {
    i18n.on("languageChanged", update);
    i18n.on("messagesChanged", update);
  };
  /** Detaches from the instance, if the instance lives longer than the application. */
  const dispose = () => {
    i18n.off("languageChanged", update);
    i18n.off("messagesChanged", update);
  };
  subscribe();
  let apps = 0;

  return {
    i18n,
    dispose,
    install(app: App) {
      subscribe();
      update();
      apps++;
      // Vue 3.5 tells when an application is unmounted
      (app as App & { onUnmount?: (callback: () => void) => void }).onUnmount?.(() => {
        if (!--apps) dispose();
      });

      const context: I18nContext = { i18n, state: readonly(state) };
      app.provide(I18N_SYMBOL, context);

      const { t, plural, ordinal, exists, n, d, currency, tError } = createTranslators(context);
      Object.assign(app.config.globalProperties, {
        $t: t,
        $plural: plural,
        $ordinal: ordinal,
        $exists: exists,
        $n: n,
        $d: d,
        $currency: currency,
        $tError: tError,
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

  return {
    ...createTranslators(context),
    i18n,
    lang: computed(() => state.lang),
    changeLanguage: ((...args) => i18n.changeLanguage(...args)) as SwiftI18n["changeLanguage"],
    loadNamespace: ((...names) => i18n.loadNamespace(...names)) as SwiftI18n["loadNamespace"],
  };
}

/** Relative dates and names of days and months: `relative`, `weekdays`, `months`, `firstDayOfWeek`. */
export function useCalendar(): Calendar {
  const context = useContext();
  const calendar = createCalendar(context.i18n);
  return track(context, calendar, Object.keys(calendar) as (keyof Calendar)[]) as Calendar;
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
        const slot = Object.prototype.hasOwnProperty.call(slots, node.tag)
          ? slots[node.tag]
          : undefined;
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
