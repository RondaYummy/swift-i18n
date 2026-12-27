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

## Generate types

```bash
npx swift-i18n types src/locales/en.json --out src/types/swift-i18n.d.ts
```

See [Type-safe translations](./safe).

## Supported files

- `locales/en.json`: messages of a language;
- `locales/en/checkout.json`: a [namespace](./namespaces).

Both can be combined.
