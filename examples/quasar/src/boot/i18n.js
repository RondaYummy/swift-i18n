import { defineBoot } from "#q-app";
import { setupQuasarI18n } from "swift-i18n/quasar";
import { options } from "virtual:swift-i18n";

// Express has a path in `req.url`, and Hono has a full address
const getLang = (url) => /^(?:\w+:\/\/[^/]+)?\/([^/?#]+)/.exec(url)?.[1];

export default defineBoot(async (context) => {
  const i18n = await setupQuasarI18n(context, {
    ...options,
    lang: ({ ssrContext }) => getLang(ssrContext ? ssrContext.req.url : location.href),
    intlLocales: { en: "en-GB" },
    persist: "choice",
    timeZone: "Europe/Kyiv",
    currency: "UAH",
    quasarLangs: {
      en: () => import("quasar/lang/en-GB.js"),
      uk: () => import("quasar/lang/uk.js"),
    },
  });

  context.router.beforeEach(async (to) => {
    if (to.params.lang) await i18n.changeLanguage(to.params.lang, { persist: false });
  });
});
