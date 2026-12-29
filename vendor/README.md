# Vendored packages

## merslim-0.4.1.tgz

Built from https://github.com/emtyty/merslim at commit
`1d573859a0819bdf81e2430efd635c8c9d1a19da`. Newer versions are not on npm, and
installing from the Git URL gives a package without `dist/`, because the
repository has no `prepare` script.

To update:

1. In a merslim checkout: `npm ci && npm test && npm run build && npm pack`.
2. Replace the `.tgz` here and update the commit above.
3. Point `merslim` in `package.json` at the new file and run `pnpm install`.
