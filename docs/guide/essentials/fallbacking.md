# Fallbacking

`fallbackLang: 'en'` to choose which language to use when your preferred language lacks a translation.

Sometimes some items will not be translated into some languages. In this example, the item `hello` is available in English but not Japanese:

```json
{
  "en": {
    "hello": "Hello, world!"
  },
  "ja": {
  }
}
```

If you want to use (say) `en` items when an item is not available in your desired locale, set the `fallbackLang` option in the `createSwiftI18n`:

```ts
const i18n = await createSwiftI18n({
  defaultLang: 'ja',
  fallbackLang: 'en',
  loader: async (lang) => {
    const module = await import(`./locales/${lang}.json`)
    return module.default
  }
});
```

## Several languages

Pass a list to try languages in order:

```ts
fallbackLang: ['uk', 'en']
```

Or choose the fallbacks per language. `default` is used for all the others:

```ts
fallbackLang: {
  'uk-UA': ['uk', 'en'],
  'pt-BR': ['pt', 'en'],
  default: 'en',
}
```

The fallback languages are loaded together with the current one. If one of them cannot be loaded, the current language works without it, the failure is reported in the console, and the file is requested again at the next language change.

## Empty translations

An empty message (`""`) counts as missing: the fallback language is used, and then the key. To show empty messages as they are, enable `returnEmptyString`:

```ts
const i18n = await createSwiftI18n({
  defaultLang: 'en',
  returnEmptyString: true,
  loader,
});
```

## Warnings

By default, falling back to fallback generates two console warnings:

```ts
[swift-i18n] Missing key "hello" in lang "ja"
[swift-i18n] Fall back to translate the keypath 'hello' with 'en' locale.
```
