# Components in messages

Use `Trans` when a sentence contains links, bold text or other components. The whole sentence stays in one message, and no raw HTML is rendered:

```json
{
  "terms": "I accept the <link>terms of use</link>, {name}",
  "cart_one": "<b>{count}</b> item in the cart",
  "cart_other": "<b>{count}</b> items in the cart"
}
```

## React

```tsx
import { Trans } from 'swift-i18n/react-plugin';

<Trans keypath="terms" vars={{ name }} components={{ link: <a href="/terms" /> }} />

<Trans keypath="cart" count={5} components={{ b: (children) => <strong>{children}</strong> }} />
```

A component is either an element, which receives the text as its children, or a function.

## Vue

```vue
<script setup lang="ts">
import { Trans } from 'swift-i18n/vue-plugin';
</script>

<template>
  <Trans keypath="terms" :vars="{ name }">
    <template #link="{ content }">
      <RouterLink to="/terms"><component :is="content" /></RouterLink>
    </template>
  </Trans>
</template>
```

Every tag is a slot. The slot receives the text inside the tag as the `content` component.

## Rules

- Tag names are up to you: `<link>`, `<b>`, `<my-tag>`. They have no attributes; put those on the component.
- Tags can be nested and self-closing: `First line<br/>second line`.
- A tag without a component shows only its text.
- Tags inside variables are plain text, so user input is safe here.
- `count`, `ordinal` and `context` work like in `plural()`, [`ordinal()`](../essentials/pluralization#positions-1st-2nd-3rd) and [`t()`](../essentials/context).
