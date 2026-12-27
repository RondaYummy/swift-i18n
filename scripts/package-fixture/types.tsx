// Compiled against the published types; every @ts-expect-error must be a real error.
import { SwiftI18n } from "swift-i18n";
import { Trans as ReactTrans, useI18n as useReact } from "swift-i18n/react-plugin";
import { useI18n as useVue } from "swift-i18n/vue-plugin";

const i18n = new SwiftI18n({ defaultLang: "en", loader: async () => ({}) });

for (const { t, plural } of [i18n, useReact(), useVue()]) {
  t("common.hello");
  t("common.hello", undefined, { escapeParameter: true });
  t("common.greeting", { name: "Al" });
  t("list.0");
  plural("common.cart_items", 5, { name: "Al" });

  // @ts-expect-error unknown key
  t("common.nope");
  // @ts-expect-error not a message
  t("common");
  // @ts-expect-error missing variables
  t("common.greeting");
  // @ts-expect-error misspelled variable
  t("common.greeting", { nme: "Al" });
  // @ts-expect-error unknown plural key
  plural("common.nope", 5);
  // @ts-expect-error missing variable
  plural("common.cart_items", 5);
}

export const element = <ReactTrans keypath="common.cart_items" count={5} />;
// @ts-expect-error unknown key
export const wrong = <ReactTrans keypath="nope" />;
