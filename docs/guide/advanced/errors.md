# Errors of an API

`tError` translates an error by its code. Put the messages under `errors`:

```json
{
  "errors": {
    "SLOT_TAKEN": "This time is already taken",
    "TOO_SHORT": "At least {min} characters",
    "404": "Nothing found",
    "ERR_NETWORK": "No connection. Check the internet",
    "unknown": "Something went wrong. Try again"
  }
}
```

```ts
const { tError } = useI18n();

try {
  await api.post('/visits', visit);
} catch (error) {
  message.value = tError(error);
}
```

It looks for a message in this order:

1. the code from the server: `code` or `error.code` in the body of the response;
2. the HTTP status, such as `404`;
3. the code of Axios, such as `ERR_NETWORK`;
4. `errors.unknown`.

The text from the server is never shown: it is usually in another language and may contain technical details.

If the server sends values in `details`, the message can use them. This response shows "At least 3 characters":

```json
{ "error": { "code": "TOO_SHORT", "details": { "min": 3 } } }
```

You can also pass values yourself: `tError(error, { min: 3 })`.

## Codes without a translation

Users see the general message, and [`onMissing`](./warnings#reporting-missing-translations) receives the key, for example `errors.NEW_CODE`. So you learn about new codes of the server.

## Other shapes of errors

```ts
const i18n = await createSwiftI18n({
  // ...
  errors: {
    prefix: 'api.problems', // instead of "errors"
    fallback: 'general', // instead of "unknown"
    getCode: (error) => error.reason,
  },
});
```

With another prefix pass it to the [CLI](./cli) too: `--keep "api.problems.*"`.
