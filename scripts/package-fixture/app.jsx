import { Trans, useI18n } from "swift-i18n/react-plugin";

export function App({ gender }) {
  const { t, ordinal } = useI18n();
  return (
    <p title={t("common.added", { name: "Al" }, { context: gender })}>
      {t("common.hello")} {t("common.greeting", { name: "Al" })} {t("list.0")}
      <Trans keypath="common.cart_items" count={5} vars={{ name: "Al" }} />
      {ordinal("common.place", 1, { race: "A" })}
    </p>
  );
}
