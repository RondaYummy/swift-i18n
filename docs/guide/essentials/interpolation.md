# Variable Interpolation

Pass variables into translations via the vars object:

```json
{
  "greeting": "Hello, {name}!"
}
```

```ts
t('greeting', { name: 'Alice' }); // "Hello, Alice!"
plural('common.items', 5, { name: 'Alice' });
```
## Right-to-left languages

`dir` of the instance is `rtl` or `ltr` for the current language. With `htmlDir: true` the library also sets `<html dir>` when the language changes.

A phone number or a Latin name may reorder the words of an Arabic or Hebrew sentence. With `isolate: true` every text value is surrounded by Unicode isolation marks (U+2068 and U+2069), which are invisible and keep the direction of the value inside it:

```ts
const i18n = await createSwiftI18n({ defaultLang: 'ar', loader, htmlDir: true, isolate: true });
```

The marks are a part of the text, so do not use the option for values that go into addresses or are compared in code. It does not apply to a [custom message format](../advanced/format).

## Values

Values are always inserted as plain text: `{name}` or `@:key` inside a value is not processed. To insert links or bold text, see [Components in messages](../advanced/trans).
