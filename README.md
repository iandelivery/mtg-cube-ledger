# MTG Cube Ledger

A Git-based ledger for a co-owner vintage Magic: The Gathering cube. Every purchase, verification, and proxy→authentic upgrade lives on the permanent record, rendered as a Scryfall-powered public cube page.

## Stack

- [SolidJS](https://www.solidjs.com/) + TypeScript
- [Vite](https://vite.dev/) + Tailwind CSS 4
- [TanStack Table/Virtual](https://tanstack.com/) + [Kobalte](https://kobalte.dev/)
- [Biome](https://biomejs.dev/) for lint/format, [Vitest](https://vitest.dev/) for tests

## Getting started

Requires Node >= 22 and pnpm.

```sh
pnpm install
pnpm dev        # dev server
pnpm build      # production build
pnpm preview    # preview the build
```

## Scripts

| Command           | Description                    |
| ----------------- | ------------------------------ |
| `pnpm dev`        | Start the dev server           |
| `pnpm build`      | Build for production           |
| `pnpm preview`    | Preview the production build   |
| `pnpm test`       | Run tests once                 |
| `pnpm test:watch` | Run tests in watch mode        |
| `pnpm typecheck`  | Type-check with `tsc --noEmit` |
| `pnpm lint`       | Lint with Biome                |
| `pnpm format`     | Auto-format with Biome         |

## Deployment

Everything runs on GitHub Actions and is hosted on GitHub Pages.

- `CI` runs `lint`, `typecheck`, `test` and `build` on every pull request and
  every push to `main`.
- `Pages` publishes the `gh-pages` branch, which holds the entire live site:

  ```
  gh-pages/                      production site, rebuilt from main
  gh-pages/pr-preview/pr-<n>/    one preview per pull request
  ```

  Each pull request gets a sticky comment linking to
  `https://iandelivery.github.io/mtg-cube-ledger/pr-preview/pr-<n>/`; the folder
  is deleted when the PR is closed or merged. Previews are limited to branches
  in this repository — fork pull requests get no write token.

`Pages` only runs when the change touches something the build consumes (the
`paths` lists in its workflow: `src/`, `public/`, `ledger/`, `scripts/`, the
dependency and config files, and the workflow itself). Docs, tests and tooling
changes never build or deploy. A path-skipped workflow leaves its checks
"Pending" on the PR, so branch protection should require the `CI` check, not
`Pages`.

Both builds pass `BASE_PATH` so Vite emits URLs under the site's subfolder
(`/mtg-cube-ledger/`, or the deeper `pr-preview/pr-<n>/` for previews). Locally
the app is served from `/` as before.

One-time repository setup: **Settings → Pages → Source: GitHub Actions**, and
**Settings → Environments → github-pages → Deployment branches and tags → No
protection**, because pull-request runs deploy from `refs/pull/<n>/merge`
rather than from a named branch.

## The ledger

Card data is plain JSONL in `ledger/` — tracked in git, reviewable in PRs, no
database:

- `ledger/cube.jsonl` — the cube as it stands; one line per printing (see `CardLine` in `src/types.ts`)
- `ledger/pending.jsonl` — incoming cards not yet added
- `ledger/sets.json` — set metadata cache (names, icons, release dates)

`node scripts/generate.mjs` turns them into the gitignored `src/data/*.json`
the app imports. Card images come from the Scryfall CDN by `scryfall_id`; a
line's `image` field overrides with a repo-local path.

**Maintaining the ledger** — adding incoming cards, installing upgrades,
correcting printings or languages, removing cards, the integrity gates, the
commit-message convention, and the audit commands — is documented step by
step in [docs/ledger-operations.md](docs/ledger-operations.md).

## License

MIT
