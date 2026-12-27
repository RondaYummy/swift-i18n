# swift-i18n

A small i18n library for Vue 3, React and plain JavaScript: type-safe keys and variables, plural rules and formats from the native `Intl` APIs, no runtime dependencies.

[![Coverage Status](https://coveralls.io/repos/github/RondaYummy/swift-i18n/badge.svg?branch=main)](https://coveralls.io/github/RondaYummy/swift-i18n?branch=main)
[![npm version](https://badge.fury.io/js/swift-i18n.svg)](https://badge.fury.io/js/swift-i18n)
![NPM Downloads](https://img.shields.io/npm/dm/swift-i18n)
[![Ask DeepWiki](https://img.shields.io/badge/Ask-DeepWiki-blue)](https://deepwiki.com/RondaYummy/swift-i18n)
[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2FRondaYummy%2Fswift-i18n.svg?type=shield&issueType=license)](https://app.fossa.com/projects/git%2Bgithub.com%2FRondaYummy%2Fswift-i18n?ref=badge_shield&issueType=license)
[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2FRondaYummy%2Fswift-i18n.svg?type=shield&issueType=security)](https://app.fossa.com/projects/git%2Bgithub.com%2FRondaYummy%2Fswift-i18n?ref=badge_shield&issueType=security)

**[Documentation](https://rondayummy.github.io/swift-i18n/guide/introduction)** · [Changelog](CHANGELOG.md) · [Migration from 1.x](https://rondayummy.github.io/swift-i18n/guide/migration)

Try it: [Vue example](https://stackblitz.com/github/RondaYummy/swift-i18n/tree/main/examples/vue) · [React example](https://stackblitz.com/github/RondaYummy/swift-i18n/tree/main/examples/react)

## Is it for you?

It fits small and medium applications that load translations as JSON and care about bundle size: about 5.7 KB gzip together with the Vue or React plugin, and less if you turn off what you do not use.

Choose [vue-i18n](https://vue-i18n.intlify.dev/) or [i18next](https://www.i18next.com/) if you need a large ecosystem of plugins, translation-service integrations or ready-made Nuxt and Next.js modules. See the [benchmark](benchmarks/README.md) for a comparison of size and speed that you can repeat.

## Installation

```bash
npm install swift-i18n
```

Create a file per language, for example `src/locales/en.json`:

```json
{
  "common": {
    "hello": "Hello, {name}!",
    "items_one": "{count} item",
    "items_other": "{count} items"
  }
}
```

## Vue 3

```ts
import { createApp } from 'vue';
import { createSwiftI18n } from 'swift-i18n/vue-plugin';
import App from './App.vue';

const i18n = await createSwiftI18n({
  defaultLang: 'en',
  fallbackLang: 'en',
  supportedLangs: ['en', 'uk'],
  loader: async (lang) => (await import(`./locales/${lang}.json`)).default,
});

createApp(App).use(i18n).mount('#app');
```

```vue
<script setup lang="ts">
import { useI18n } from 'swift-i18n/vue-plugin';

const { t, plural, n, lang, changeLanguage } = useI18n();
</script>

<template>
  <p>{{ t('common.hello', { name: 'Alice' }) }}</p>
  <p>{{ plural('common.items', 5) }}, {{ n(1234.5) }}</p>
  <button @click="changeLanguage('uk')">{{ lang }}</button>
</template>
```

## React

```tsx
import { createRoot } from 'react-dom/client';
import { createSwiftI18n } from 'swift-i18n/react-plugin';
import App from './App';

const I18nProvider = await createSwiftI18n({
  defaultLang: 'en',
  fallbackLang: 'en',
  supportedLangs: ['en', 'uk'],
  loader: async (lang) => (await import(`./locales/${lang}.json`)).default,
});

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <App />
  </I18nProvider>
);
```

```tsx
import { useI18n } from 'swift-i18n/react-plugin';

export default function App() {
  const { t, plural, n, lang, changeLanguage } = useI18n();
  return (
    <>
      <p>{t('common.hello', { name: 'Alice' })}</p>
      <p>{plural('common.items', 5)}, {n(1234.5)}</p>
      <button onClick={() => changeLanguage('uk')}>{lang}</button>
    </>
  );
}
```

## Features

- [Pluralization](https://rondayummy.github.io/swift-i18n/guide/essentials/pluralization) with the rules of every language, also for "1st, 2nd, 3rd"
- [Variants](https://rondayummy.github.io/swift-i18n/guide/essentials/context) by gender or another context
- [Interpolation](https://rondayummy.github.io/swift-i18n/guide/essentials/interpolation) and [linked messages](https://rondayummy.github.io/swift-i18n/guide/advanced/linked)
- [Fallback languages](https://rondayummy.github.io/swift-i18n/guide/essentials/fallbacking), several in order or different per language
- [Formatting](https://rondayummy.github.io/swift-i18n/guide/essentials/helpers) of numbers, money and dates with one time zone and currency for the whole application; "today", "tomorrow", "2 days ago"
- [Errors of an API](https://rondayummy.github.io/swift-i18n/guide/advanced/errors) translated by their codes
- [Type-safe keys and variables](https://rondayummy.github.io/swift-i18n/guide/advanced/safe), generated from your JSON
- [Components inside messages](https://rondayummy.github.io/swift-i18n/guide/advanced/trans) without raw HTML
- [Namespaces](https://rondayummy.github.io/swift-i18n/guide/advanced/namespaces) to load translations in parts
- [Server-side rendering](https://rondayummy.github.io/swift-i18n/guide/advanced/ssr) and hydration, a ready-made setup for [Quasar](https://rondayummy.github.io/swift-i18n/guide/quasar/started)
- [Vite plugin](https://rondayummy.github.io/swift-i18n/guide/advanced/vite) that updates messages without a page reload and keeps types up to date
- [CLI](https://rondayummy.github.io/swift-i18n/guide/advanced/cli) that finds missing translations and unused keys
- [Reports](https://rondayummy.github.io/swift-i18n/guide/advanced/warnings) of missing translations from production
- [Escaping](https://rondayummy.github.io/swift-i18n/guide/advanced/escape) for messages rendered as HTML
- [Custom message format](https://rondayummy.github.io/swift-i18n/guide/advanced/format), for example ICU

## Contributing

See the [contributing guide](.github/CONTRIBUTING.md). Report vulnerabilities as described in the [security policy](SECURITY.md).

## License

[MIT](LICENSE)
