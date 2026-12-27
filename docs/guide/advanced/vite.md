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

## Options

| Option | Default | |
| --- | --- | --- |
| `locales` | required | Folder with `en.json` or [`en/checkout.json`](./namespaces) |
| `base` | `'en'` | Language that the others are compared with |
| `types` | `'src/swift-i18n.d.ts'` with TypeScript | File for the generated types, or `false` |
| `strict` | `false` | Fail `vite build` if translations are incomplete |

The file with types must be covered by `include` in `tsconfig.json`. Commit it if you check types without running Vite first, for example in CI.

If you wrote the types by hand or with the [CLI](./cli) before, delete the old file.
