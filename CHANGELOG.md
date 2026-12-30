# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/), and the project follows [Semantic Versioning](https://semver.org/).

## 2.5.2 (2026-12-30)

### Fixed

- An exception in an event listener made `changeLanguage()` fail and the next listeners, such as the Vue or React adapter, did not run. It is reported in the console now
- `off()` did not remove a listener added with `once()`
- Languages named like properties of objects, such as `constructor`, were taken for loaded ones
- Vue `<Trans>` showed `[object Object]` for tags like `<constructor>` without a slot
- The memory of keys reported to `onMissing` grew without a limit. It holds 1000 keys now

## 2.5.1 (2026-12-30)

### Fixed

- A fallback language that cannot be loaded made `init()`, `changeLanguage()` and `loadNamespace()` fail. The chosen language works now, the failure is reported in the console, and the fallback is requested again next time
- `setMessages()` called while a language or a namespace was loading was overwritten by the loaded messages
- Vite plugin: a `__proto__` or `constructor` key in a locale file could change the prototypes of the build process
- React `<Trans>` threw if a translation put text inside a tag that is a void element, such as `<br>`. The text is shown after the element now

## 2.5.0 (2026-12-30)

### Changed behaviour

Check these after the update, they can change the text or the language that users see:

- `plural()` uses the `_zero` form for a count of `0` in every language that has such a key, not only in languages with a plural form for zero
- A locale without an exact match is matched by its script: `zh-HK` and `zh-Hant` choose `zh-TW` instead of `zh-CN`, `sr-Latn-RS` chooses `sr-Latn`, and `no` chooses `nb`
- A key with dots that exists as it is, such as `"a.b": "text"`, is found now. Before, only nested objects were searched
- `messageCompiler` is called also for messages without variables, once for each message and language. ICU syntax, such as apostrophes, works the same in all messages
- Each warning is printed once and not on every render

### Added

- `i18n.dir` and the `htmlDir`, `htmlLang` and `isolate` options for right-to-left languages
- `storage` option: another name of the saved language, your own storage, or none. The Vite plugin has `storageKey`, and `detectRequestLanguage()` has `cookieName`
- `dispose()` of the Vue plugin and of the React provider. Vue 3.5 calls it when the application is unmounted
- Tests on Windows and Linux, with the oldest supported Vue and React, on Node.js 18 and 20, and end-to-end tests in a browser. A release is published only if they pass

### Fixed

- Fallback translations are remembered, so they are as fast as the others
- CLI: on Node.js 18.3–18.10 commands without `--base` failed, because `en` was not used as the default

The library is about 0.5 KB larger.

## 2.4.1 (2026-12-30)

### Fixed

- A very long `Accept-Language` header could keep the server busy for a second: `detectRequestLanguage()` reads only its first 1024 characters now
- A detected language without messages made `init()` fail, so the application did not start. It switches to `defaultLang` now and does not overwrite the saved language
- CLI and Vite plugin: texts inside `plural`, `select` and `selectordinal` of ICU messages were reported as unknown and missing variables

## 2.4.0 (2026-12-27)

### Added

- Quasar: `lang` option to take the language from the address of the page, on the server and in the browser
- `intlLocales` option to format by another locale than the language: `{ en: 'en-GB' }`. `i18n.intlLocale` is the current one
- `languageAliases` option to show another language instead of one that is not supported: `{ ru: 'uk' }`. Works in the browser, in `detectRequestLanguage()` and in the `preload` script of the Vite plugin
- `persist: 'choice'` option to remember only the languages that users select, not the detected ones
- `changeLanguage(lang, { persist: false })` to change the language without remembering it

### Changed

- **The language is detected by all languages of the browser** (`navigator.languages`), not only by the first one. For example, a browser with German and then Polish now gets Polish if German is not supported. The server already worked this way. It concerns applications with `supportedLangs` and visitors without a saved language

### Fixed

- Vite plugin: the `preload` script could choose another language than the library for locales such as `zh-Hant-TW`

## 2.3.0 (2026-12-27)

### Added

- Vite plugin: `preload` option to load the language together with the application
- Vite plugin: `features` option to leave out unused parts of the library, down to 4.1 KB

### Changed

- Vite plugin: in the build every language contains the messages it lacks, so the base language is not loaded as a fallback
- Messages are parsed once and remembered: `t()` is 10 to 30 times faster, `plural()` 4 to 7 times
- `swift-i18n usage` skips files without translations and remembers unchanged files: from 15 seconds to 1 on a project with 590 files, and to 0.3 when repeated

## 2.2.1 (2026-12-27)

### Fixed

- Vite plugin: the page was reloaded after every change of messages in projects with Tailwind CSS

## 2.2.0 (2026-12-27)

### Added

- [`swift-i18n/quasar`](https://rondayummy.github.io/swift-i18n/guide/quasar/started): a boot function with SSR and language packs of Quasar
- `timeZone`, `currency` and `formats` options; `setDefaults()` changes the first two
- `currency(amount)` without a code and with amounts in the smallest units (`minor`)
- `useCalendar()` with `relative()` ("today", "tomorrow", "2 days ago"), `weekdays()`, `months()` and `firstDayOfWeek()`. It is loaded only by applications that use it
- `compare()` to sort by the alphabet of the language
- `tError()` translates errors of an API by their codes
- `d()` accepts strings and names of formats

### Changed

- `Intl` objects are cached, so formatting of long lists is much faster

### Fixed

- The server did not receive the saved language when a user followed a link from another site: the cookie is `SameSite=Lax` now

## 2.1.0 (2026-12-27)

### Added

- [Vite plugin](https://rondayummy.github.io/swift-i18n/guide/advanced/vite): updates messages without a page reload, generates types and reports missing translations
- `swift-i18n usage`: finds missing and unused keys in the code
- `ordinal()` for "1st, 2nd, 3rd"
- Variants of a message by gender or another context: `added@female`
- `onMissing` to report missing translations
- `exists()` to check a key
- `setMessages()` to replace messages

## 2.0.0 (2026-12-27)

See the [migration guide](https://rondayummy.github.io/swift-i18n/guide/migration).

### Added

- `Trans` component for links and other components inside messages
- Namespaces: `namespaceLoader`, `namespaces` and `loadNamespace()`
- Server-side rendering: `lang`, `initialState`, `getState()`, `serializeState()` and `detectRequestLanguage()`
- Several fallback languages, also per language
- `n()`, `d()` and `currency()` for the current language
- CLI: `swift-i18n check` and `swift-i18n types`
- Type checks for variables and for the keys of `plural()`
- `returnEmptyString` option

### Changed

- The package is a native ES module without runtime dependencies
- `changeLanguage()` uses loaded messages; `load()` refreshes them
- An empty message counts as missing
- `@:key` inside a variable is plain text
- `escapeParameter` escapes all documented characters and removes event handlers and script URLs

### Fixed

- Vue components did not update when the language changed
- User input in variables could cause an endless recursion
- Server-side rendering and import in Node.js failed
- Plural forms of the fallback language were chosen by the rules of the current language
- The last language change could be overridden by a slower earlier one
- The language from the cookie was not checked against `supportedLangs`
- `plural()` failed for codes such as `zh_CN`
- `t` from the React hook was a new function on every render
- `t()` failed for keys that go through a string

### Removed

- `resolveKey()`, which was internal

## 1.3.0 (2025-08-24)

- Custom message format

Older versions are listed on [npm](https://www.npmjs.com/package/swift-i18n?activeTab=versions).
