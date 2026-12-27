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
Values are always inserted as plain text: `{name}` or `@:key` inside a value is not processed. To insert links or bold text, see [Components in messages](../advanced/trans).
