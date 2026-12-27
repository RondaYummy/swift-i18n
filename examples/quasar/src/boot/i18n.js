import { defineBoot } from "#q-app";
import { setupQuasarI18n } from "swift-i18n/quasar";
import { options } from "virtual:swift-i18n";

export default defineBoot(async (context) => {
  await setupQuasarI18n(context, {
    ...options,
    timeZone: "Europe/Kyiv",
    currency: "UAH",
    quasarLangs: {
      en: () => import("quasar/lang/en-US.js"),
      uk: () => import("quasar/lang/uk.js"),
    },
  });
});
