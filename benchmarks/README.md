# Benchmark

Every library translates the same messages in Node.js; the bundles are minified by esbuild without Vue and React.

```bash
npm ci && npm run build # in the repository root
cd benchmarks
npm install
npm start
```

Results on Windows, Node.js 24, December 2026 (i18next 27.2.17, react-i18next 18.0.5, vue-i18n 11.7.0):

| Calls per millisecond | swift-i18n | i18next | vue-i18n |
| --- | --: | --: | --: |
| Plain text | 22421 | 286 | 51 |
| Variables | 3339 | 115 | 42 |
| Plural, the same number | 889 | 67 | 40 |
| Plural, different numbers | 143 | 63 | 40 |

| First translation of 10,000 different messages | swift-i18n | i18next | vue-i18n |
| --- | --: | --: | --: |
| Milliseconds | 13 | 90 | 247 |

| Size without the framework | KB gzip |
| --- | --: |
| swift-i18n + Vue | 6.5 |
| swift-i18n + React | 6.3 |
| i18next + react-i18next | 18.7 |
| vue-i18n | 25.9 |

## How to read it

- The first four rows translate the same messages again and again, like components that re-render. swift-i18n remembers results, so the advantage is large only when they repeat: with 100,000 different numbers, which do not fit its cache, plural forms are about 2 times as fast as in i18next, not 13.
- Speed rarely matters here: even the slowest result is over 30,000 translations per second, far more than a page needs. Size is the practical difference.
- The other libraries do more, which costs time and size. swift-i18n has no plugins, devtools or built-in ICU format.
- vue-i18n is smaller if messages are precompiled at build time with its bundler plugin; this is not measured.
