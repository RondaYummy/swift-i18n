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

For a count of `0` the `_zero` form is used in every language, also in those where zero has no plural form of its own:

```json
{
  "cart_zero": "Your cart is empty",
  "cart_one": "{count} item",
  "cart_other": "{count} items"
}
```

Positions do not have it: `ordinal()` follows only the rules of the language.

If the form is missing, the key without a form (`common.items`) is used, and then the [fallback language](./fallbacking) with its own rules. The [CLI](../advanced/cli) finds missing forms.

## Positions: 1st, 2nd, 3rd

Positions have their own rules in many languages. Add `_ordinal` before the form and use `ordinal()`:

```json
{
  "place_ordinal_one": "{count}st place",
  "place_ordinal_two": "{count}nd place",
  "place_ordinal_few": "{count}rd place",
  "place_ordinal_other": "{count}th place"
}
```

```js
ordinal('place', 1); // "1st place"
ordinal('place', 22); // "22nd place"
ordinal('place', 11); // "11th place"
```

Ukrainian needs `_few` (3-є) and `_other` (5-е), German only `_other`. Vue templates can also use `$ordinal`, and `<Trans>` has the `ordinal` property.
