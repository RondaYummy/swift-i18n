# Namespaces

Large applications can load translations in parts, for example per page. The common messages still come from `loader`; add `namespaceLoader` for the rest:

```ts
const i18n = await createSwiftI18n({
  defaultLang: 'en',
  loader: async (lang) => (await import(`./locales/${lang}.json`)).default,
  namespaceLoader: async (lang, namespace) =>
    (await import(`./locales/${lang}/${namespace}.json`)).default,
});
```

Load a namespace before you show the page. Its messages are available under its name:

```ts
const { t, loadNamespace } = useI18n();

await loadNamespace('checkout');
t('checkout.title'); // "title" from locales/en/checkout.json
```

A good place is a route guard or loader:

```ts
router.beforeEach(async (to) => {
  if (to.meta.namespace) await i18n.i18n.loadNamespace(to.meta.namespace);
});
```

- Every file is loaded once.
- Loaded namespaces are also loaded for the next languages, before the switch.
- Components update when a namespace arrives.
- `namespaces: ['checkout']` in the options loads namespaces together with the first language.
