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
| Plain text | 22124 | 247 | 45 |
| Variables | 3578 | 99 | 37 |
| Plural | 803 | 59 | 36 |

| Size without the framework | KB gzip |
| --- | --: |
| swift-i18n + Vue | 5.7 |
| swift-i18n + React | 5.6 |
| i18next + react-i18next | 18.7 |
| vue-i18n | 25.9 |

## How to read it

- Every library translates the same messages again and again, like components that re-render. swift-i18n remembers parsed messages, and the first use of each one is slower.
- Speed rarely matters here: even the slowest result is over 30,000 translations per second, far more than a page needs. Size is the practical difference.
- The other libraries do more, which costs time and size. swift-i18n has no plugins, devtools or built-in ICU format.
- vue-i18n is smaller if messages are precompiled at build time with its bundler plugin; this is not measured.
