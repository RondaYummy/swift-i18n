# Quasar

`swift-i18n/quasar` connects the library in a boot file. It works in all modes, and with SSR it also:

- creates a separate instance for every request, so users never get each other's language;
- chooses the language by the saved cookie and the `Accept-Language` header;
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

One address now has several languages. If a proxy or a CDN caches the pages, send `Vary: Cookie, Accept-Language` or do not cache them.
