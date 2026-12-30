# Server-side rendering

On the server every request needs its own instance with an explicit language. The browser then continues with the same language and messages, so hydration finds no differences and nothing is loaded twice.

:::warning
Do not share one instance between requests: a language change would affect all users.
:::

## Server

```ts
import { SwiftI18n, detectRequestLanguage, serializeState } from 'swift-i18n';

const lang = detectRequestLanguage({
  supportedLangs: ['en', 'uk'],
  defaultLang: 'en',
  cookie: request.headers.get('cookie'),
  acceptLanguage: request.headers.get('accept-language'),
  // cookieName: 'my_lang', if the `storage` option changes it
});

// Servers usually work in UTC, so set the time zone of your users
const i18n = new SwiftI18n({ defaultLang: 'en', lang, loader, timeZone: 'Europe/Kyiv' });
await i18n.init();

// Vue: app.use(createVueI18n(i18n))
// React: const I18nProvider = createReactI18n(i18n)

const script = `<script>window.__I18N__ = ${serializeState(i18n.getState())}</script>`;
```

Always use `serializeState` for inline scripts. `JSON.stringify` alone lets a message with `</script>` break out of the script.

Set the language of the page too: `<html lang="uk">`, and for right-to-left languages the direction: `<html lang="ar" dir={i18n.dir}>`.

## Browser

```ts
const i18n = new SwiftI18n({
  defaultLang: 'en',
  supportedLangs: ['en', 'uk'],
  loader,
  initialState: window.__I18N__,
});
```

The messages are available right away, without `init()`.

## Language in the address

If the address contains the language, pass it as `lang` and detect it only when it is missing:

```ts
const lang = supportedLangs.find((item) => item === params.lang) ?? detectRequestLanguage({ /* ... */ });
```

Quasar has [an option](../quasar/started#language-in-the-address) for this.

## How a language is chosen

The languages of the visitor are tried in their order. For each one an exact match is preferred, then a more general one (`uk-UA` gives `uk`), then the same language of another region (`pt` gives `pt-BR`). Among regions the one with the same script wins: `zh-HK` gives `zh-TW` rather than `zh-CN`, and `sr-Latn-RS` gives `sr-Latn`. The old names `iw`, `in` and `no` mean `he`, `id` and `nb`.

## Similar languages

A visitor may prefer a language that you do not have, but understand another one better than the next in the list. Set `languageAliases`:

```ts
detectRequestLanguage({
  supportedLangs: ['en', 'uk'],
  defaultLang: 'en',
  languageAliases: { ru: 'uk' },
  // ...
});
```

- An alias keeps its place in the list: `ru, en` gives `uk`, and `en, ru` gives `en`.
- `ru` also stands for `ru-RU` and `ru-UA`.
- If you add `ru` to `supportedLangs` later, its alias is not used.

`SwiftI18n` and `createSwiftI18n` have the same option for detection in the browser. It needs `supportedLangs`. With the Vite plugin set it [once](./vite#similar-languages).

## What to remember

By default the library remembers every language in a cookie and in `localStorage`, also a detected one. If you add a language later, visitors who prefer it still get the old one. To remember only what users select, set `persist`:

```ts
const i18n = new SwiftI18n({ defaultLang: 'en', supportedLangs, loader, persist: 'choice' });

await i18n.init(); // remembers nothing
await i18n.changeLanguage('uk'); // remembers
await i18n.changeLanguage('uk', { persist: false }); // does not remember
```

Pass `{ persist: false }` when a user did not select the language on this device, for example if it comes from their account. It works with both values of the option, also in `useI18n()` and `$changeLanguage`.

The cookie lives for 30 days. By default every visit extends it, and with `'choice'` only `changeLanguage()` to another language does. `localStorage` has no limit, but the server does not see it.

The `lang` attribute of the page is updated, unless you set `htmlLang: false`. The `dir` attribute is updated only with `htmlDir: true`.

## Where to remember

The `storage` option changes the name of the cookie and of the `localStorage` key, replaces both with your own storage, or turns remembering off:

```ts
new SwiftI18n({ defaultLang: 'en', loader, storage: 'my_lang' });
new SwiftI18n({ defaultLang: 'en', loader, storage: { get: () => settings.lang, set: (lang) => (settings.lang = lang) } });
new SwiftI18n({ defaultLang: 'en', loader, storage: false });
```

`get()` is synchronous. On the server pass the same name to `detectRequestLanguage` as `cookieName`; with your own storage, pass the saved language as `lang`. With the Vite plugin and `preload` set [`storageKey`](./vite#options).

## When the instance lives longer than the application

The Vue plugin and the React provider listen to the instance. If it is shared and outlives them, for example in micro-frontends or tests, detach them:

```ts
const plugin = createVueI18n(i18n);
plugin.dispose(); // Vue 3.5 does it itself when the application is unmounted

const I18nProvider = createReactI18n(i18n);
I18nProvider.dispose();
```

## Next.js (App Router)

```tsx
// app/i18n-provider.tsx
'use client';

import { useState, type ReactNode } from 'react';
import { SwiftI18n, type I18nState } from 'swift-i18n';
import { createReactI18n } from 'swift-i18n/react-plugin';
import { loader } from './loader';

export function I18n({ state, children }: { state: I18nState; children: ReactNode }) {
  const [Provider] = useState(() =>
    createReactI18n(new SwiftI18n({ defaultLang: 'en', loader, initialState: state }))
  );
  return <Provider>{children}</Provider>;
}
```

```tsx
// app/layout.tsx
import { cookies, headers } from 'next/headers';
import { SwiftI18n, detectRequestLanguage } from 'swift-i18n';
import { I18n } from './i18n-provider';
import { loader } from './loader';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const lang = detectRequestLanguage({
    supportedLangs: ['en', 'uk'],
    defaultLang: 'en',
    cookie: (await cookies()).toString(),
    acceptLanguage: (await headers()).get('accept-language'),
  });
  const i18n = new SwiftI18n({ defaultLang: 'en', lang, loader });
  await i18n.init();

  return (
    <html lang={lang}>
      <body>
        <I18n state={i18n.getState()}>{children}</I18n>
      </body>
    </html>
  );
}
```

Next.js serializes the props itself, so `serializeState` is not needed. Server components can call `i18n.t()` directly.

## Nuxt

```ts
// plugins/i18n.ts
import { SwiftI18n, detectRequestLanguage, type I18nState } from 'swift-i18n';
import { createVueI18n } from 'swift-i18n/vue-plugin';

export default defineNuxtPlugin(async (nuxtApp) => {
  const state = useState<I18nState | undefined>('i18n');
  const headers = useRequestHeaders(['cookie', 'accept-language']);
  const supportedLangs = ['en', 'uk'];
  const options = { defaultLang: 'en', supportedLangs, loader };

  const i18n = new SwiftI18n(
    state.value
      ? { ...options, initialState: state.value }
      : {
          ...options,
          lang: detectRequestLanguage({
            supportedLangs,
            defaultLang: 'en',
            cookie: headers.cookie,
            acceptLanguage: headers['accept-language'],
          }),
        }
  );
  if (import.meta.server) {
    await i18n.init();
    state.value = i18n.getState();
  }
  nuxtApp.vueApp.use(createVueI18n(i18n));
});
```

## Quasar

Use the [ready-made boot function](../quasar/started).
