# Migration from 1.x

Version 2.0 fixes bugs that could not be fixed without changing behavior. Most applications only need to update the package.

## Package

- The package is an ES module. `require()` works in Node.js 20.19, 22.12 and newer.
- `events` is not needed anymore: `npm uninstall events`.
- React 18 and Vue 3.3 are the oldest supported versions.

## Messages

- `@:key` inside a **variable** is plain text now. Links work only in messages.
- An empty message uses the fallback language. Enable [`returnEmptyString`](./essentials/fallbacking#empty-translations) to show it as it is.
- `plural()` prefers the key without a form in the current language to a form in the fallback language.
- A custom `messageCompiler` receives the language of the message instead of the current one.

## Loading

- `changeLanguage()` does not load a language again. Call `load(lang)` to refresh messages.
- Fallback languages are loaded before the `languageChanged` event instead of after it.
- If the language is changed several times in a row, the last call wins.

## Escaping

`escapeParameter` now also escapes `&`, `/` and `=`, and removes event handlers and script URLs from the message. Do not use it for plain text output, or the text will be escaped twice.

## TypeScript

- `t()` accepts only keys of messages, not of groups: `t('common')` is an error.
- `plural()` checks its keys too.
- The `fallbackLang` property can be a string, a list or an object.
- `resolveKey()` was internal and is removed.
