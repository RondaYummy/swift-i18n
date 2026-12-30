## Debugging missing translations

### Runtime warnings

`swift-i18n` supports the **runtime key warnings** mechanism, which helps find problems with translation keys during development.
This allows you to quickly detect errors in localization keys that `TypeScript` cannot check statically.


#### The framework will output `console.warn` if one of the following occurs during the call to `t()`:
- Key not found in locale
- The value is empty or not a string
- If supportedLangs is passed, then when attempting to change the language to one that is not supported

By default, `warnOnMissing` is enabled. To disable it, pass `warnOnMissing: false` to the `swift-i18n` configuration.

## Reporting missing translations

Use `onMissing` to find missing translations that only your users see, for example with Sentry:

```ts
const i18n = await createSwiftI18n({
  defaultLang: 'en',
  fallbackLang: 'en',
  loader,
  onMissing: ({ key, lang, usedLang }) => {
    Sentry.captureMessage(`Missing translation: ${key} (${lang})`, {
      level: 'warning',
      extra: { usedLang },
    });
  },
});
```

- It is called once per key and language, no matter how many times the component renders. A warning in the console is printed once too. To limit memory, only the last 1000 are remembered, so with more missing keys than that some are reported again.
- `usedLang` is the fallback language that was used, or `undefined` if the user sees the key.
- It works even with `warnOnMissing: false`.
- Load a [namespace](./namespaces) before you use its keys, or they are reported too.

## Checking a key

`exists` tells whether there is a message, without a warning. It is useful for keys that come from a server:

```ts
const { t, exists } = useI18n();

const text = exists(`errors.${code}`) ? t(`errors.${code}`) : t('errors.unknown');
```

It checks the current language with its fallbacks. Pass a language to check only that one: `exists('home.title', 'uk')`. For plural messages check a form: `exists('items_other')`.
