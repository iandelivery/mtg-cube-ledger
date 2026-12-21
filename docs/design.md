# Cube Tracker — Design

A vintage MTG cube (~360–720 singletons) co-owned by three people, mixing proxies and
authentic cards. This document records the design settled during grilling sessions
on 2026-12-20.

## Background

- Tracked today in Moxfield, which fails the trio's needs: no commit history, no
  custom per-card properties, no shared-ownership model.
- New cards arrive by purchase, trade, or rediscovery; they sometimes wait in a
  holding state before being verified and physically put into the cube.
- Two of the three owners will never use Git; one owner (the developer) does all
  Git work.

## Rejected alternatives

| Option | Why rejected |
|---|---|
| Local SQLite DB as source of truth | Binary blob in Git — unmergeable, unreviewable; would require building a whole app for the other two owners |
| Google Sheets as entry point | Accessible (via proxy) but rejected by the owner: he hates working in tables |
| Per-card YAML files | Considered when owners might hand-edit; died once nobody edits by hand — JSONL stayed as the machine format |
| CubeCobra | No per-card ownership/condition/proxy tracking |
| Deckbox / Dragon Shield | No custom fields, no shared-cube model |
| Airtable / Notion | Friendly UI but weak version history; locked to a service |
| Weekly scheduled Scryfall refresh | Print metadata is immutable; only a cron nobody asked for — enrichment is event-driven (on push) |
| Tracking prices | Dropped by decision — purchase prices and card values are out of scope entirely |
| Tracking card condition | Dropped in schema grilling — the trio does not track condition |
| `acquired` date field | Dropped in schema grilling — Git history is the ledger; commit dates already mark when each card entered the pipeline |
| Proxy quality tiers (premium vs home print) | Binary `status` kept; `proxy_style` captures the real distinction (faithful vs custom art); nuance lives in `notes` |
| Updating the repo only when cards enter the cube | Rejected — cards in hand would exist only in someone's memory for weeks; record when they enter the pipeline, consume at inclusion |
| ID-only pending entries (`scryfall_id · owner · notes`) | The purchased printing and language would vanish at swap time — the upgraded line would keep the proxy's printing and lie about what is owned; pending entries are full future card lines |
| Public/private data split | Nicknames make it moot — owner nicknames display publicly |
| Keeping Moxfield as a synced view | Killed; the generated page replaces it outright |
| GitHub Pages | Works, but Cloudflare Pages chosen as host (free, CN-reachable, no paid plan needed) |
| Python (uv) for CLI and scripts | Superseded — the TypeScript site pulled the stack to Node; one language across scripts and app |
| React for the site | SolidJS chosen — signals-based fine-grained reactivity instead of React's re-render model |
| Self-contained single-file HTML + vanilla JS | Considered for "simple"; superseded when the site moved to TypeScript + SolidJS + Vite |
| Runtime fetch() of page data | Build-time import chosen — page and data deploy as one atomic artifact |
| Cloudflare Pages Git integration (CF runs the build) | Splits build truth across two CI systems; Actions → wrangler keeps validation gating deployment |
| StyleX (Meta atomic CSS-in-JS) | Solid-compatible with an official Vite plugin, but earns its keep at multi-engineer scale; a solo one-page repo takes CSS Modules |
| Formisch (form library) | The page is read-only by decision — zero forms exist anywhere; the CLI input surface is `parseArgs` and stays zero-dependency |
| TLA-ts (formal model checking) | The pending lifecycle's invariants are pinned by vitest; a research tool shipped 2026-12-19 — at most a standalone design experiment outside this repo |
| npm (package manager) | Superseded by pnpm — faster installs and the owner's daily driver |
| Solid 1.x | Solid 2.0 went stable in Nov 2026; fresh builds take the current major — first-class async, draft-first stores, smaller API |

## Settled decisions

### Source of truth

`cube.jsonl` in the **public** GitHub repo `mtg-cube-ledger`. One line per
physical card in the cube.

- Machine-written only — no human ever edits the file by hand.
- Deterministic serialization: sorted keys, cards ordered by
  `(color_category, name)`, so every diff is a clean one-line change per card edit.
- Git history is the audit ledger: who acquired what, when, and every proxy
  upgrade, permanently.

### Data model — both JSONL files

One line per physical card. `cube.jsonl` holds cards currently in the cube;
`pending.jsonl` holds cards waiting to be verified and inserted — a pending entry is a
**future cube line** and uses the same schema (with `status: authentic` always,
and `proxy_style` forbidden there).

| Property | Rules |
|---|---|
| `name` | Scryfall canonical name |
| `scryfall_id` | **Primary key.** Singleton within each file — the same id appearing in both files at once is the upgrade state (proxy held, authentic waiting) |
| `set` + `collector_number` | Exact printing owned; kept despite being derivable from `scryfall_id`, so ledger diffs stay human-readable. The pair is an exact Scryfall lookup key — every add/edit resolves it and fails loudly on a combo that doesn't exist |
| `status` | `proxy` \| `authentic` — binary, no tiers |
| `proxy_style` | `faithful` \| `custom` — **proxy lines only**; the validator rejects it on authentic lines. `faithful` reproduces the original printing, `custom` has its own art/print |
| `image` | Optional repo path (`images/<card>.jpg`); the generator prefers it over Scryfall art when present |
| `language` | Optional, defaults to `en`; enum below |
| `owner` | Single nickname; one owner per card (no joint shares) |
| `uncertain` | Optional `true` — recorded doubt about a card's printing/language identity; valid in both files; absent means fine. Pending entries get it by default; cube lines with it render a "?" badge |
| `color_category` | `w` \| `u` \| `b` \| `r` \| `g` \| `multicolor` \| `colorless` \| `lands` — computed at add time from Scryfall `colors` + `type_line`; never hand-set. Drives grouping and filters |
| `mana_value` | Scryfall-derived; never hand-set. Drives sorting and grouping |
| `rarity` | Scryfall-derived — `common` \| `uncommon` \| `rare` \| `mythic` \| `special` \| `bonus`; never hand-set |
| `type_line` | Scryfall-derived card type line; drives card-type grouping |
| `notes` | Optional free text — the pressure valve for anything unmodeled |

Language enum — mirrors Scryfall's [language table](https://scryfall.com/docs/api/languages);
the validator hardcodes these codes:

`en` English · `es` Spanish · `fr` French · `de` German · `it` Italian ·
`pt` Portuguese · `ja` Japanese · `ko` Korean · `ru` Russian ·
`zhs` Simplified Chinese · `zht` Traditional Chinese · `he` Hebrew ·
`la` Latin · `grc` Ancient Greek · `ar` Arabic · `sa` Sanskrit ·
`ph` Phyrexian · `qya` Quenya · `dw` Dwarvish · `tlh` Klingon

Vintage cubes realistically touch `en` plus the ten core translations; the exotic
codes exist because Scryfall archives everything — keep them legal anyway. Note:
store the `lang` code from Scryfall Card objects (`ja`, `zhs`), not the printed
codes on card faces (`jp`, `cs`).

Rules:

- Duplicates are rejected — the cube is singleton.
- No price, condition, or acquired field exists anywhere in the system.

### Pending cards — `pending.jsonl`

Cards that exist but aren't yet in the cube — bought, traded, found, pulled from
another binder — recorded as soon as they enter the pipeline. **Provenance is
irrelevant**: a pending card is just a card awaiting verification and insertion.
A pending entry is a **full card line** — the same schema as the cube file —
because install needs the printing and language as identified:

- `pending add` resolves the card and exact printing via Scryfall, recording the
  `set`, `collector_number`, and `language` as identified. An ID-only entry would
  lose exactly that: at swap time the flipped line would silently keep the
  proxy's printing and lie about what is owned.
- `status` is always `authentic`; `proxy_style` is forbidden.
- Entries are added `uncertain: true` by default (opt out with `--verified` when
  the card was inspected in person); `pending install` refuses uncertain entries
  unless `--force`.
- `pending verify` clears the flag after the card checks out; `pending reject`
  removes a failed entry in its own commit — the story lives in the commit
  message, the physical card stays outside the system, and a replacement is just
  a fresh `pending add`.
- Pending fields are modifiable at any time — verification usually means
  correcting the recorded printing/language before clearing the flag. Install
  adopts the line's values **as last edited**.
- Singleton is enforced **within each file** — one line per `scryfall_id` in
  `cube.jsonl`, one in `pending.jsonl`. The same card in both files at once
  (proxy held in the cube, authentic waiting in pending) *is* the upgrade state;
  duplicates within a file are rejected.
- When the card physically enters the cube, one CLI command consumes the pending
  entry in a single commit: it moves the line into `cube.jsonl` — flipping the
  proxy placeholder (overwriting printing and language with the pending line's
  values as last edited) — or inserts it fresh if the card had no placeholder.
- Each file stays physically truthful: `cube.jsonl` always mirrors what is *in the
  cube*; `pending.jsonl` mirrors what is *waiting to get in*.

### Set catalog cache — `sets.json`

Scryfall's set catalog is incremental — new sets appear, old ones never change.
The repo carries a committed cache of it (code, name, icon SVG URI per set):

- Refreshed manually via `cube update-sets` — fits the no-schedule rule; cache
  diffs are additive lines, ledger-friendly.
- The generator uses it for set names and set-symbol icons on the page without
  calling Scryfall per build.
- The validator uses it as an offline existence check for `set` codes.
- Add-time correctness does **not** depend on the cache: `set` codes enter the
  system copied from resolved Scryfall card objects, valid by construction. The
  cache is defense in depth plus display data.

Languages, by contrast, stay a hardcoded enum — that table is frozen at 20
entries; sets grow monthly.

### Data entry — CRUD CLI

A zero-dependency Node CLI (`scripts/cube.mjs`) is the **only** write path:

- `add` — resolves the card against the Scryfall API, auto-fills the
  Scryfall-derived fields (`scryfall_id`, set, collector number, color category,
  mana value, rarity, type line, image), validates the entry, inserts in
  deterministic order.
- `edit` — updates fields on a card in **either file** (printing corrections,
  language, notes, image override, the `uncertain` flag). Keyed by
  `scryfall_id`, which is unique across the system, so the target is
  unambiguous. This is how a pending card gets corrected when inspection
  reveals what it really is.
- `remove` — deletes a card line.
- `list` — queries the cube.
- `update-sets` — refresh `sets.json` from Scryfall's set catalog.
- `pending add` — record a card awaiting verification; Scryfall-resolved full
  line with `status: authentic`, `uncertain: true` by default (`--verified` opts out).
- `pending list` — review waiting cards.
- `pending verify` — clear `uncertain` after the card checks out.
- `pending install` — move a pending entry into the cube in one commit: flip the
  proxy placeholder (adopting the recorded printing and language) or insert
  fresh; refuses uncertain entries unless `--force`.
- `pending reject` — remove a failed entry; its story lives in the commit message.

The workflow this implies, accepted explicitly: **co-owners touch nothing**. They
report purchases in chat; the developer runs the script, commits, pushes. The
developer is the system's single write path and availability bottleneck.

### CI/CD

GitHub Actions, triggered on every push — event-driven only, no schedules:

1. `setup-node` + `pnpm/action-setup` — Node 22 with pnpm store cache
2. `biome check` — lint + format
3. `tsc --noEmit` — type check
4. `vitest run` — serializer determinism, singleton, swap, data-contract tests
5. Validate both JSONL files (schema + per-file singleton checks)
6. Enrich and re-verify changed cards from Scryfall — images, metadata, and a
   cross-check that each changed line's name/set/collector_number still resolves
   to an exact print
7. Generate — both JSONL files → `src/data/`, then `vite build`
8. `wrangler pages deploy dist` — the Cloudflare API token lives in repo secrets;
   if any step above fails, nothing deploys

### Hosting

Cloudflare Pages, free tier, `*.pages.dev` public URL, deployed by CI via
`wrangler pages deploy`.

### The page

Behavior parity with Moxfield's cube page — same view styles, sorting, and
grouping, minus price. Nothing silently assumed: the full specification lives in
[docs/page-spec/spec.md](page-spec/spec.md), with a parity checklist in
[docs/page-spec/moxfield-parity.md](page-spec/moxfield-parity.md).

- Built with SolidJS + Vite + TypeScript; cube and pending data are build-time
  imported from `src/data/` — no runtime fetch, no loading states.
- Image grid of the full cube. Card images **hotlink Scryfall's CDN** (permitted
  use; same practice as CubeCobra) — the generator derives each URL straight from
  `scryfall_id`:
  `https://cards.scryfall.io/{version}/front/{id[0]}/{id[1]}/{id}.jpg`
  (grid renders `small`, detail/hover renders `normal`). No image URLs are stored
  and none are fetched at build time — the URLs are immutable, so browsers cache
  them for ~a year after first load. The `image` override wins when present and
  is served from Cloudflare Pages' own CDN. Images lazy-load.
- Limitation: URL derivation covers single-faced cards only (a DFC's back face
  needs the API). Irrelevant for a vintage cube; the `image` override handles it
  if one ever arrives.
- Per-card badges: owner nickname, PROXY/AUTHENTIC tag (styled by `proxy_style`),
  language when non-English, and a "?" badge on cards flagged `uncertain`.
- Search and filters: color category, owner, status (+ faithful/custom
  sub-filter), language, uncertain-only toggle; substring search across name,
  owner, and notes. View modes (grid/table/stack), grouping, and sorting are
  specified in docs/page-spec/spec.md.
- A small "incoming" strip rendering `pending.jsonl` — cards waiting to be checked
  and inserted, uncertain ones visibly marked.
- No prices render anywhere.

### Tech stack

**Scripts and CLI** — plain Node 22 `.mjs` ES modules, deliberately
zero-dependency: stdlib `fetch`, `fs/promises`, `node:util.parseArgs`. No build
step — scripts run directly with `node scripts/…`. Deterministic JSONL comes
from pre-sorted keys and `JSON.stringify`.

**Site** — SolidJS 2.0 + Vite + TypeScript (`@solidjs/vite-plugin`; the HTML
shell lives in `src/Document.tsx`, replacing `index.html`). The generator
emits `src/data/cube.json` and `src/data/pending.json`; the app **build-time
imports** them, so the deployed bundle is atomic — page and data can never
disagree. Solid signals drive the filter/search state.

**Styling** — CSS Modules (`.module.css`, Vite-native, zero dependencies) plus
plain custom properties for theme constants. One page, one developer — no
styling framework.

**Contract** — TS types in `src/` define the data shape; a vitest fixture test
runs a sample `cube.jsonl` through the generator and asserts output conformance,
so the JS generator and the TS app cannot drift apart silently.

**Quality** — Biome (lint + format, one config for TS and `.mjs` alike); vitest
(serializer determinism, singleton checks, swap logic, data contract); `tsc
--noEmit` in CI — with TypeScript the types *are* the contract, so they get
enforced (Vite/esbuild strip types without checking).

**Packaging** — one root `package.json` with `"type": "module"`; pnpm; Node 22
pinned via `engines` and `packageManager`.

## Planned repo layout

```
cube.jsonl                 # source of truth — cards in the cube
pending.jsonl              # intake queue — cards waiting to be verified and inserted
sets.json                  # cached Scryfall set catalog — refreshed by `cube update-sets`
package.json               # root manifest — "type": "module", Node 22, npm
scripts/
  cube.mjs                 # CLI — add/edit/remove/list/update-sets + pending add/list/install
  validate.mjs             # schema + per-file singleton checks
  enrich.mjs               # Scryfall enrichment + re-verification of changed lines
  generate.mjs             # both JSONL files → src/data/ JSON for the app
src/                       # SolidJS + Vite + TypeScript app
tests/                     # vitest — serializer, singleton, swap, data-contract tests
.github/workflows/deploy.yml
docs/design.md             # this document
```

## Open items

- Confirm co-owners can reach `*.pages.dev` from their networks (Cloudflare is
  generally CN-reachable; verify with the actual people).
- Upgrade history is visible via Git log (each swap is a one-line commit); build a
  rendered history view only if a real need appears.
