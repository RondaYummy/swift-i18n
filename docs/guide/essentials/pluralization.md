# Pluralization

`plural(key, count, vars?)` picks the form for the number by the rules of the language (`Intl.PluralRules`). Add the form to the key: `_zero`, `_one`, `_two`, `_few`, `_many` or `_other`.

English has two forms:

```json
{
  "common": {
    "items_one": "{count} item",
    "items_other": "{count} items"
  }
}
```

Ukrainian has four; `_other` is used for fractions:

```json
{
  "common": {
    "items_one": "{count} річ",
    "items_few": "{count} речі",
    "items_many": "{count} речей",
    "items_other": "{count} речі"
  }
}
```

```js
plural('common.items', 1); // "1 item"  | "1 річ"
plural('common.items', 3); // "3 items" | "3 речі"
plural('common.items', 5); // "5 items" | "5 речей"
```

If the form is missing, the key without a form (`common.items`) is used, and then the [fallback language](./fallbacking) with its own rules. The [CLI](../advanced/cli) finds missing forms.
