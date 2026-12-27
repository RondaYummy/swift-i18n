# Quasar

`swift-i18n/quasar` connects the library in a boot file. It works in all modes, and with SSR it also:

- creates a separate instance for every request, so users never get each other's language;
- chooses the language by [the address](#language-in-the-address), the saved cookie and the `Accept-Language` header;
- passes the language and the messages to the browser, so nothing is loaded twice and hydration finds no differences;
- switches the language of Quasar components and the `lang` attribute of the page.

The [example](https://github.com/RondaYummy/swift-i18n/tree/main/examples/quasar) is a complete application with SSR, tested with `@quasar/app-vite` 3.

## Setup

```js
// quasar.config.js
export default defineConfig(() => ({
  boot: ['i18n'],
  build: {
    vitePlugins: [['swift-i18n/vite', { locales: 'src/locales' }]],
  },
}));
```

```js
// src/boot/i18n.js
import { defineBoot } from '#q-app';
import { setupQuasarI18n } from 'swift-i18n/quasar';
import { options } from 'virtual:swift-i18n';

export default defineBoot(async (context) => {
  await setupQuasarI18n(context, {
    ...options,
    timeZone: 'Europe/Kyiv',
    currency: 'UAH',
    quasarLangs: {
      en: () => import('quasar/lang/en-US.js'),
      uk: () => import('quasar/lang/uk.js'),
    },
  });
});
```

Then use the library [like in any Vue application](../vue/started):

```vue
<script setup>
import { useI18n } from 'swift-i18n/vue-plugin';

const { t, changeLanguage } = useI18n();
</script>
```

## Language in the address

If every language has its own addresses, such as `/en/prices` and `/pl/prices`, read the language from there with the `lang` option:

```js
// src/boot/i18n.js
// Express has a path in `req.url`, and Hono has a full address
const getLang = (url) => /^(?:\w+:\/\/[^/]+)?\/([^/?#]+)/.exec(url)?.[1];

export default defineBoot(async (context) => {
  const i18n = await setupQuasarI18n(context, {
    ...options,
    lang: ({ ssrContext }) => getLang(ssrContext ? ssrContext.req.url : location.href),
    persist: 'choice',
  });

  // Links to pages in other languages
  context.router.beforeEach(async (to) => {
    if (to.params.lang) await i18n.changeLanguage(to.params.lang, { persist: false });
  });
});
```

`lang` is a string or a function that receives the parameters of the boot file. The language from it is preferred to the cookie and to the settings of the browser. If it is `undefined` or not in `supportedLangs`, as for `/prices`, the language is detected as usual.

The function runs on the server and in the browser, so it must give the same result in both. With SSR the browser continues with the language of the rendered page.

With [`persist: 'choice'`](../advanced/ssr#what-to-remember) a visit to `/pl/prices` does not change the saved language. Save it when a user selects a language in the menu:

```js
await changeLanguage('pl');
await router.push('/pl/prices');
```

Routes, redirects, `hreflang` and the sitemap are up to the application.

## Outside of components

`setupQuasarI18n` returns the instance. Pass it on to the code that needs it, for example to Pinia stores:

```js
export default defineBoot(async (context) => {
  const i18n = await setupQuasarI18n(context, { /* ... */ });
  context.store.use(() => ({ i18n: markRaw(i18n) }));
});
```

:::warning
With SSR do not keep the instance in a variable of a module. The server handles many users at once, and they would share one language. For the same reason functions in `utils` should receive `t` as a parameter.
:::

## Caching pages

If the language is not in the address, one address has several languages. If a proxy or a CDN caches the pages, send `Vary: Cookie, Accept-Language` or do not cache them.
