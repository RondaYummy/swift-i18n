## Using the escape parameter option

To help mitigate XSS risks when you render translations as HTML (`v-html`, `dangerouslySetInnerHTML`), swift-i18n provides the `escapeParameter` option. When enabled, it escapes interpolation parameters and sanitizes the final translated HTML.

#### For example:

```ts
// enable `escapeParameter` globally
const i18n = await createSwiftI18n({
  defaultLang: 'en',
  loader,
  escapeParameter: true,
})

// or enable it per translation
t('message.welcome', { name }, { escapeParameter: true })
```

#### How it works

When the escape parameter option is enabled:

- HTML special characters (`<`, `>`, `"`, `'`, `&`, `/`, `=`) in interpolation parameters are escaped
- The final translated HTML is sanitized:
  - Event handler attributes (`onclick`, `onerror`, etc.) and `srcdoc` are removed
  - `href`, `src`, `action`, `formaction`, `data` and `poster` attributes are removed if they contain a `javascript:`, `vbscript:` or non-image `data:` URL
  - `style` attributes that contain a script URL are removed

> [!WARNING]
> The messages themselves must come from a source you trust. This option protects against unsafe *parameters*; it is not a general HTML sanitizer. Do not put parameters inside `<script>` or `<style>` elements.

Leave the option off for plain text output (`{{ t('key') }}` in Vue, `{t('key')}` in React): the framework already escapes it, and the text would be escaped twice.

#### Example

```ts
const input = '<img src=x onerror=alert(1)>'

// Without escape parameter (DANGEROUS):
$t('message.hello', { name: input })
// Result: Hello <strong><img src=x onerror=alert(1)></strong>!

// With escape parameter (SAFE):
$t('message.hello', { name: input }, { escapeParameter: true })
// Result: Hello <strong>&lt;img src&#x3D;x onerror&#x3D;alert(1)&gt;</strong>!
```
