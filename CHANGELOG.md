# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/), and the project follows [Semantic Versioning](https://semver.org/).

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
