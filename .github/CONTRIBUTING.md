# Contributing to swift-i18n

Issues and pull requests are welcome. Please write them in English.

## Development

```bash
npm ci
npm test
```

| Command | What it does |
| --- | --- |
| `npm test` | Unit and integration tests in watch mode (Vitest) |
| `npm run lint` | ESLint and Prettier; `npm run format` fixes the formatting |
| `npm run typecheck` | TypeScript |
| `npm run check:package` | Packs the library and tests the archive in Node.js and TypeScript |
| `npm run size` | Checks the gzip size, needs `npm run build` |
| `npm run docs:dev` | Documentation |

CI runs all of them for every pull request.

## Pull requests

- Create a branch from `main`.
- Add a test. Tests of the plugins use real Vue and React, without mocks.
- Update the documentation and `CHANGELOG.md` if users will notice the change.
- Do not commit `dist`.
- Use [Conventional Commits](https://www.conventionalcommits.org/): `fix: ...`, `feat: ...`.

## Releases

For maintainers:

1. Replace "unreleased" in `CHANGELOG.md` with the date and commit it.
2. Run `npm version major`, `minor` or `patch`.
3. Run `git push --follow-tags`.

The `Release` workflow tests the tag, publishes it to npm and creates a GitHub release. It uses [trusted publishing](https://docs.npmjs.com/trusted-publishers), which is configured once in the settings of the package on npmjs.com: repository `RondaYummy/swift-i18n`, workflow `release.yml`.
