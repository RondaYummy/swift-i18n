"use client";

import {
  cloneElement,
  createContext,
  Fragment,
  useContext,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";
import { SwiftI18n } from "../i18n.js";
import type { RichNode } from "../rich.js";
import type { BundlesMap, Options, OrdinalKey, PluralKey, TranslationKey } from "../types/index.js";

export interface I18nApi {
  i18n: SwiftI18n;
  lang: string;
  bundles: BundlesMap;
  t: SwiftI18n["t"];
  plural: SwiftI18n["plural"];
  ordinal: SwiftI18n["ordinal"];
  exists: SwiftI18n["exists"];
  n: SwiftI18n["n"];
  d: SwiftI18n["d"];
  currency: SwiftI18n["currency"];
  changeLanguage: SwiftI18n["changeLanguage"];
  loadNamespace: SwiftI18n["loadNamespace"];
}

const I18nContext = createContext<I18nApi | undefined>(undefined);

function createApi(i18n: SwiftI18n): I18nApi {
  return {
    i18n,
    lang: i18n.lang,
    bundles: i18n.allBundles,
    t: i18n.t.bind(i18n) as SwiftI18n["t"],
    plural: i18n.plural.bind(i18n) as SwiftI18n["plural"],
    ordinal: i18n.ordinal.bind(i18n) as SwiftI18n["ordinal"],
    exists: i18n.exists.bind(i18n),
    n: i18n.n.bind(i18n),
    d: i18n.d.bind(i18n),
    currency: i18n.currency.bind(i18n),
    changeLanguage: i18n.changeLanguage.bind(i18n),
    loadNamespace: i18n.loadNamespace.bind(i18n),
  };
}

export function createReactI18n(i18n: SwiftI18n) {
  // The functions are recreated only when translations change. Between changes they
  // are stable, so they can be used as dependencies of effects and memos.
  let api = createApi(i18n);
  const update = () => {
    api = createApi(i18n);
  };
  i18n.on("languageChanged", update);
  i18n.on("messagesChanged", update);

  const subscribe = (listener: () => void) => {
    i18n.on("languageChanged", listener);
    i18n.on("messagesChanged", listener);
    return () => {
      i18n.off("languageChanged", listener);
      i18n.off("messagesChanged", listener);
    };
  };
  const getSnapshot = () => api;

  return function I18nProvider({ children }: { children?: ReactNode }) {
    const value = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
  };
}

export function useI18n(): I18nApi {
  const api = useContext(I18nContext);
  if (!api) throw new Error("useI18n must be used inside I18nProvider");
  return api;
}

export interface TransProps {
  keypath: TranslationKey | PluralKey | OrdinalKey;
  vars?: Record<string, any>;
  /** Selects the plural form, like `plural()`. */
  count?: number;
  /** Selects the form for a position, like `ordinal()`. */
  ordinal?: boolean;
  /** Selects a variant, like the `context` option of `t()`. */
  context?: string;
  /** An element or a render function for every tag of the message. */
  components?: Record<string, ReactElement | ((children: ReactNode) => ReactNode)>;
}

/** Renders a message with tags: `Read <link>the terms</link>`. */
export function Trans({ keypath, vars, count, ordinal, context, components = {} }: TransProps) {
  const { i18n } = useI18n();

  const render = (nodes: RichNode[]): ReactNode =>
    nodes.map((node, index) => {
      if (typeof node === "string") return node;
      const children = node.children.length ? render(node.children) : undefined;
      const component = Object.prototype.hasOwnProperty.call(components, node.tag)
        ? components[node.tag]
        : undefined;
      if (typeof component === "function") {
        return <Fragment key={index}>{component(children)}</Fragment>;
      }
      if (!component) return <Fragment key={index}>{children}</Fragment>;
      return children === undefined
        ? cloneElement(component, { key: index })
        : cloneElement(component, { key: index }, children);
    });

  return <>{render(i18n.rich(keypath, vars, count, { ordinal, context }))}</>;
}

export async function createSwiftI18n(options?: Options) {
  const i18n = new SwiftI18n(options);
  await i18n.init();
  return createReactI18n(i18n);
}
