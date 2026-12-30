# Custom Message Format

:::tip Supported Versions
:new: 1.3+
:::

If you want to use a message format like ICU Message Format, you can use a custom format by implementing the message compiler yourself.

:::warning
This topic requires understanding Swift I18n message format compilation and how formats are resolved.
:::

:::warning
The feature is experimental. It may receive breaking changes or be removed in the future.
:::

## Message Compiler implementation

You can make a message compiler by implementing functions with the following interfaces.

The following is a TypeScript type definition:

```js
export type MessageCompiler = (
  message: string | unknown,
  ctx: {
    locale: string;
    key: string;
    onError?: (err: CompileError) => void;
  }
) => MessageFunction;
```

The following is an example of a message compiler implementation that uses [`intl-messageformat`](https://formatjs.io/docs/intl-messageformat/) to support the ICU Message format.

```ts
import IntlMessageFormat from "intl-messageformat";

import type { MessageCompiler, CompileError, MessageContext } from "swift-i18n";

export const messageCompiler: MessageCompiler = (
  message,
  { locale, key, onError }
) => {
  if (typeof message === "string") {
    /**
     * You can tune your message compiler performance more with your cache strategy or also memoization at here
     */
    const formatter = new IntlMessageFormat(message, locale);
    return (ctx: MessageContext) => {
      return formatter.format(ctx.values);
    };
  } else {
    /**
     * for AST.
     * If you would like to support it,
     /**
      * You need to transform locale messages such as `json`, `yaml`, etc. with the bundle plugin.
      */
    if (onError) {
      onError(
        new Error("AST format for messages is not supported") as CompileError
      );
    }
    return () => key;
  }
};
```

## Message compiler registration

After implementing message compiler, set the `messageCompiler` option as follows (the React plugin takes the same options):

```ts
import { createSwiftI18n } from "swift-i18n/vue-plugin";
import { messageCompiler } from "./compilation";

const i18n = await createSwiftI18n({
  defaultLang: "en",
  loader,
  messageCompiler,
});
```

Example in the translation file:

```json
{
  "common": {
    "hello": "Hello {name}, you have {count, plural, one {# message} other {# messages}}"
  }
}
```

Example of use and substitution in a template:

```html
<h1>{{ t('common.hello', { name: "John", count: 5 }) }}</h1>
```

Result obtained:

```js
Hello John, you have 5 messages

```

## Notes

- The compiler is called once for each message and language, and the function that it returns is reused. It is called also for messages without variables, then `values` is empty. So the syntax of your format, for example apostrophes of ICU, works the same in every message.
- `locale` is the language of the message. It differs from the current language when a fallback is used. If the language has a locale in [`intlLocales`](../essentials/helpers#another-locale), `locale` is that one: `en-GB` for `en`.
- For [components in messages](./trans) create `IntlMessageFormat` with `ignoreTag: true`, so that it leaves the tags to swift-i18n.
