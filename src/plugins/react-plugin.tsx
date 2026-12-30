"use client";

import {
  cloneElement,
  createContext,
  Fragment,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";
import { createCalendar, type Calendar } from "../calendar.js";
import { SwiftI18n } from "../i18n.js";
import type { RichNode } from "../rich.js";
import type { BundlesMap, Options, OrdinalKey, PluralKey, TranslationKey } from "../types/index.js";

const METHODS = [
  "t",
  "plural",
  "ordinal",
  "exists",
  "tError",
  "n",
  "d",
  "currency",
  "compare",
  "changeLanguage",
  "loadNamespace",
] as const;

export interface I18nApi extends Pick<SwiftI18n, (typeof METHODS)[number]> {
  i18n: SwiftI18n;
  lang: string;
  bundles: BundlesMap;
}

const I18nContext = createContext<I18nApi | undefined>(undefined);

function createApi(i18n: SwiftI18n): I18nApi {
  const methods = METHODS.map((name) => [name, (i18n[name] as () => unknown).bind(i18n)]);
  return { ...Object.fromEntries(methods), i18n, lang: i18n.lang, bundles: i18n.allBundles };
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

  function I18nProvider({ children }: { children?: ReactNode }) {
    const value = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
  }
  /** Detaches from the instance, if the instance lives longer than the provider. */
  I18nProvider.dispose = () => {
    i18n.off("languageChanged", update);
    i18n.off("messagesChanged", update);
  };
  return I18nProvider;
}

export function useI18n(): I18nApi {
  const api = useContext(I18nContext);
  if (!api) throw new Error("useI18n must be used inside I18nProvider");
  return api;
}

/** Relative dates and names of days and months: `relative`, `weekdays`, `months`, `firstDayOfWeek`. */
export function useCalendar(): Calendar {
  const api = useI18n();
  // A new `api` means another language or time zone
  return useMemo(() => createCalendar(api.i18n), [api]);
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

/** Elements that cannot have children. */
const VOID_ELEMENT = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;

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
      if (children === undefined) return cloneElement(component, { key: index });
      if (typeof component.type === "string" && VOID_ELEMENT.test(component.type)) {
        // React throws for children of `<br>` or `<img>`: the text follows the element
        return (
          <Fragment key={index}>
            {cloneElement(component)}
            {children}
          </Fragment>
        );
      }
      return cloneElement(component, { key: index }, children);
    });

  return <>{render(i18n.rich(keypath, vars, count, { ordinal, context }))}</>;
}

export async function createSwiftI18n(options?: Options) {
  const i18n = new SwiftI18n(options);
  await i18n.init();
  return createReactI18n(i18n);
}
