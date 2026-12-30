# Vite plugin

The plugin does three things during development, every time you save a file with messages:

- updates the page **without a reload**, so an open form or dialog stays as it is;
- updates the [types](./safe) of keys and variables;
- prints missing messages, plural forms and variables in the terminal. Broken JSON is shown over the page.

It works only on your computer and during the build. Applications do not get any larger, except for a small method that replaces messages.

## Setup

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { swiftI18n } from 'swift-i18n/vite';

export default defineConfig({
  plugins: [vue(), swiftI18n({ locales: 'src/locales' })],
});
```

```ts
// main.ts
import { options } from 'virtual:swift-i18n';
import { createSwiftI18n } from 'swift-i18n/vue-plugin'; // or react-plugin

const i18n = await createSwiftI18n(options);
```

`options` contains the languages and the loaders for all files in the folder, so you do not write them yourself. The base language becomes `defaultLang` and `fallbackLang`. Override anything you need:

```ts
await createSwiftI18n({ ...options, fallbackLang: { 'uk-UA': 'uk', default: 'en' } });
```

You can keep your own `loader`. Types and checks work with it too, but the page is reloaded when messages change.

## Only one file for a user

In the build every language contains the messages it lacks, taken from the base language. So a user loads one file, and the base language is not needed as a fallback. If a translation is complete, nothing is added.

For the same reason `fallbackLang` is not set in the build. If you set it yourself, that language is loaded too.

## Faster first page

By default the browser loads the application, runs it, and only then asks for the messages. With `preload` it asks for them right away:

```ts
swiftI18n({ locales: 'src/locales', preload: true });
```

The plugin adds a small inline script to the page. It chooses the language like the library does, by the saved one and by all languages of the browser, and starts loading its file.

- Do not use it with server-side rendering: the messages are already in the page.
- Do not use it if the language comes from the address: the script does not know about it and may load another file.
- If your Content Security Policy forbids inline scripts, the script does not run, and everything works as without it.

## Similar languages

Set [`languageAliases`](./ssr#similar-languages) in the plugin:

```ts
swiftI18n({ locales: 'src/locales', languageAliases: { ru: 'uk' } });
```

They become a part of `options`, so the application and the `preload` script choose the same language. If you do not use `options`, pass them to the application too.

## Smaller library

Leave out the parts that your application does not use:

```ts
swiftI18n({
  locales: 'src/locales',
  features: { html: false, warnings: false },
});
```

| Feature | What it is | Size, gzip |
| --- | --- | --: |
| `html` | The [`escapeParameter`](./escape) option for messages rendered as HTML | 0.6 KB |
| `trans` | The [`<Trans>`](./trans) component | 0.3 KB |
| `warnings` | [Warnings](./warnings) in the console; `onMissing` still works | 0.3 KB |
| `tError` | The [`tError()`](./errors) function | 0.3 KB |

With everything turned off the library takes 4.9 KB instead of 6.5 KB.

It affects only the build, so you still see warnings during development. If your code uses something that is turned off, the build stops with an error.

## Options

| Option | Default | |
| --- | --- | --- |
| `locales` | required | Folder with `en.json` or [`en/checkout.json`](./namespaces) |
| `base` | `'en'` | Language that the others are compared with |
| `types` | `'src/swift-i18n.d.ts'` with TypeScript | File for the generated types, or `false` |
| `strict` | `false` | Fail `vite build` if translations are incomplete |
| `preload` | `false` | Start loading the language together with the application, see [below](#faster-first-page) |
| `languageAliases` | none | Languages to show instead of those that are not supported, see [above](#similar-languages) |
| `storageKey` | `swift_i18n_lang` | The name under which the [language is remembered](./ssr#where-to-remember), or `false`. It becomes `storage` in `options` |
| `features` | all on | Parts of the library to leave out, see [below](#smaller-library) |

The file with types must be covered by `include` in `tsconfig.json`. Commit it if you check types without running Vite first, for example in CI.

If you wrote the types by hand or with the [CLI](./cli) before, delete the old file.
