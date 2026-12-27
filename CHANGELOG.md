# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/), and the project follows [Semantic Versioning](https://semver.org/).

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
