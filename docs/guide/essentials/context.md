# Context

Some messages depend on something other than a number, most often on gender. Add variants with `@`:

```json
{
  "added": "{name} додає фото",
  "added@female": "{name} додала фото",
  "added@male": "{name} додав фото"
}
```

```ts
t('added', { name }, { context: 'female' }); // "Олена додала фото"
t('added', { name }, { context: 'male' }); // "Андрій додав фото"
t('added', { name }); // "Саша додає фото"
```

- The message without a variant is required. It is used when there is no context or no such variant, so choose a neutral text for it.
- The name of the context is up to you: `@formal`, `@admin`, `@mobile`.
- Each language has only the variants it needs. English can have `added` alone.

## With plural forms

The form follows the variant:

```json
{
  "photos_one": "{count} photo",
  "photos_other": "{count} photos",
  "photos@female_one": "her photo",
  "photos@female_other": "her {count} photos"
}
```

```ts
plural('photos', 5, {}, { context: 'female' }); // "her 5 photos"
```

`<Trans>` has the `context` property.
