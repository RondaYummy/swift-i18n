# CLI

## Check translations

```bash
npx swift-i18n check src/locales --base en
```

Compares every language with the base one and reports:

- missing, unused and empty messages;
- missing plural forms, by the rules of each language;
- variables that are missing or misspelled.

```text
✓ en
✗ uk
    missing plural form: common.items_few
    missing: home.title
    missing variable {name}: common.hello

Problems found: 3
```

The exit code is `1` if there are problems, so the command can be used in CI.

A language may leave out [variants](../essentials/context) such as `added@female`, or have more of them.

## Find keys in the code

```bash
npx swift-i18n usage src --locales src/locales
```

```text
✗ Not in translations:
    src/Cart.vue:14  cart.totl

! Not used in code:
    home.oldBanner

? Cannot check, the key is known only at runtime:
    src/Errors.tsx:8  t(code)
```

The command reads `.js`, `.jsx`, `.ts`, `.tsx` and `.vue` files, except tests, and understands `t`, `plural`, `ordinal`, `exists`, `tError`, the same functions with `$`, `<Trans keypath>` and functions renamed with `const { t: translate } = useI18n()`.

Keys with an unknown part are matched by the rest: ``t(`errors.${code}`)`` uses all `errors.*`. A key is also considered used if it appears in the code as a string, for example in a list of menu items.

The exit code is `1` if the code uses a key that has no message. Unused keys are only printed, because the command cannot see keys that come from a server. List those with `--keep`, then `--strict` can fail on the others:

```bash
npx swift-i18n usage src --locales src/locales --strict --keep "errors.*" --keep "roles.*"
```

The command never changes your files. Results for unchanged files are kept in `node_modules/.cache/swift-i18n`, so the next runs are much faster. Use `--no-cache` to parse everything again.

## Generate types

```bash
npx swift-i18n types src/locales/en.json --out src/types/swift-i18n.d.ts
```

See [Type-safe translations](./safe). With Vite the [plugin](./vite) does it for you.

## Supported files

- `locales/en.json`: messages of a language;
- `locales/en/checkout.json`: a [namespace](./namespaces).

Both can be combined.
