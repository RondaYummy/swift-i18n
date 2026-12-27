# Type-safe translations

TypeScript can check message keys and variables. With Vite the [plugin](./vite) generates the types and keeps them up to date. Otherwise generate them from the base language with the [CLI](./cli):

```bash
npx swift-i18n types src/locales/en.json --out src/types/swift-i18n.d.ts
```

Run the command again when the messages change, for example in the `predev` and `prebuild` scripts. The file must be covered by `include` in `tsconfig.json`.

```ts
t('common.hello', { name: 'Alice' });

t('common.helo'); // error: unknown key
t('common.hello'); // error: variables are missing
t('common.hello', { nme: 'Alice' }); // error: "name" is missing
plural('common.itms', 5); // error: unknown key
```

Variables are not checked in messages that use the ICU format or link to other messages.

## Keys only

Without the CLI you can derive the types from the JSON file. TypeScript reads its messages as `string`, so only the keys are checked:

```ts
import 'swift-i18n';
import en from '../locales/en.json';

type MessageSchema = typeof en;

declare module 'swift-i18n' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Translations extends MessageSchema {}
}
```

## Dynamic keys

When a key is known only at runtime, say so explicitly:

```ts
import type { TranslationKey } from 'swift-i18n';

t(`errors.${code}` as TranslationKey);
```
