# Cube Tracker — Design

Root design document for MTG Cube Ledger. It carries two parts: the product
design settled during grilling sessions on 2026-12-20, and the design-system
foundations reverse-engineered from the frontend source on 2026-12-22. This
file supersedes the former `docs/design.md`, whose content was merged here.

- Token architecture: [tokens.json](tokens.json) (canonical, W3C DTCG) and
  [../../src/tokens.css](../../src/tokens.css) (CSS projection, lives with the
  app)
- Component contracts: [COMPONENTS.md](COMPONENTS.md)
- Page behavior: [../page-spec/spec.md](../page-spec/spec.md)

# Part 1 — Product design

A vintage MTG cube (~360–720 singletons) co-owned by three people, mixing
proxies and authentic cards.

## Background

- Tracked today in Moxfield, which fails the trio's needs: no commit history,
  no custom per-card properties, no shared-ownership model.
- New cards arrive by purchase, trade, or rediscovery; they sometimes wait in a
  holding state before being verified and physically put into the cube.
- Two of the three owners will never use Git; one owner (the developer) does
  all Git work.

## Rejected alternatives

| Option                                                  | Why rejected                                                                                                                                                                                      |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local SQLite DB as source of truth                      | Binary blob in Git — unmergeable, unreviewable; would require building a whole app for the other two owners                                                                                       |
| Google Sheets as entry point                            | Accessible (via proxy) but rejected by the owner: he hates working in tables                                                                                                                      |
| Per-card YAML files                                     | Considered when owners might hand-edit; died once nobody edits by hand — JSONL stayed as the machine format                                                                                       |
| CubeCobra                                               | No per-card ownership/condition/proxy tracking                                                                                                                                                    |
| Deckbox / Dragon Shield                                 | No custom fields, no shared-cube model                                                                                                                                                            |
| Airtable / Notion                                       | Friendly UI but weak version history; locked to a service                                                                                                                                         |
| Weekly scheduled Scryfall refresh                       | Print metadata is immutable; only a cron nobody asked for — enrichment is event-driven (on push)                                                                                                  |
| Tracking prices                                         | Dropped by decision — purchase prices and card values are out of scope entirely                                                                                                                   |
| Tracking card condition                                 | Dropped in schema grilling — the trio does not track condition                                                                                                                                    |
| `acquired` date field                                   | Dropped in schema grilling — Git history is the ledger; commit dates already mark when each card entered the pipeline                                                                             |
| Proxy quality tiers (premium vs home print)             | Binary `status` kept; `proxy_style` captures the real distinction (faithful vs custom art); nuance lives in `notes`                                                                               |
| Updating the repo only when cards enter the cube        | Rejected — cards in hand would exist only in someone's memory for weeks; record when they enter the pipeline, consume at inclusion                                                                |
| ID-only pending entries (`scryfall_id · owner · notes`) | The purchased printing and language would vanish at swap time — the upgraded line would keep the proxy's printing and lie about what is owned; pending entries are full future card lines         |
| Public/private data split                               | Nicknames make it moot — owner nicknames display publicly                                                                                                                                         |
| Keeping Moxfield as a synced view                       | Killed; the generated page replaces it outright                                                                                                                                                   |
| GitHub Pages                                            | Works, but Cloudflare Pages chosen as host (free, CN-reachable, no paid plan needed)                                                                                                              |
| Python (uv) for CLI and scripts                         | Superseded — the TypeScript site pulled the stack to Node; one language across scripts and app                                                                                                    |
| React for the site                                      | SolidJS chosen — signals-based fine-grained reactivity instead of React's re-render model                                                                                                         |
| Self-contained single-file HTML + vanilla JS            | Considered for "simple"; superseded when the site moved to TypeScript + SolidJS + Vite                                                                                                            |
| Runtime fetch() of page data                            | Build-time import chosen — page and data deploy as one atomic artifact                                                                                                                            |
| Cloudflare Pages Git integration (CF runs the build)    | Splits build truth across two CI systems; Actions → wrangler keeps validation gating deployment                                                                                                   |
| StyleX (Meta atomic CSS-in-JS)                          | Solid-compatible with an official Vite plugin, but earns its keep at multi-engineer scale; superseded — the repo adopted Tailwind v4 utility styling with a semantic `@theme` token layer instead |
| Formisch (form library)                                 | The page is read-only by decision — zero forms exist anywhere; the CLI input surface is `parseArgs` and stays zero-dependency                                                                     |
| TLA-ts (formal model checking)                          | The pending lifecycle's invariants are pinned by vitest; a research tool shipped 2026-12-19 — at most a standalone design experiment outside this repo                                            |
| npm (package manager)                                   | Superseded by pnpm — faster installs and the owner's daily driver                                                                                                                                 |
| Solid 1.x                                               | Solid 2.0 went stable in Nov 2026; fresh builds take the current major — first-class async, draft-first stores, smaller API                                                                       |

## Settled decisions

### Source of truth

`ledger/cube.jsonl` — **tracked in git**. One line per physical card in the
cube. Operator decision 2026-12-22: the ledger is version-controlled so git
history is the audit ledger (who acquired what, when, and every proxy upgrade).

- Machine-written only — no human ever edits the file by hand.
- Deterministic serialization: sorted keys, cards ordered by
  `(color_category, name)`, so every diff is a clean one-line change per card
  edit.
- `src/data/` (the generated app payload) stays gitignored — regeneration is
  lossless, and tracking it would create a drifting second copy.

### Data model — both JSONL files

One line per physical card. `cube.jsonl` holds cards currently in the cube;
`pending.jsonl` holds cards waiting to be verified and inserted — a pending
entry is a **future cube line** and uses the same schema (with
`status: authentic` always, and `proxy_style` forbidden there).

| Property                   | Rules                                                                                                                                                                                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                     | Scryfall canonical name                                                                                                                                                                                                          |
| `scryfall_id`              | **Primary key.** Singleton within each file — the same id appearing in both files at once is the upgrade state (proxy held, authentic waiting)                                                                                   |
| `set` + `collector_number` | Exact printing owned; kept despite being derivable from `scryfall_id`, so ledger diffs stay human-readable. The pair is an exact Scryfall lookup key — every add/edit resolves it and fails loudly on a combo that doesn't exist |
| `status`                   | `proxy` \| `authentic` — binary, no tiers                                                                                                                                                                                        |
| `proxy_style`              | `faithful` \| `custom` — **proxy lines only**; the validator rejects it on authentic lines. `faithful` reproduces the original printing, `custom` has its own art/print                                                          |
| `foil`                     | Optional `true` — foil finish, present only on foil lines; absent means nonFoil. A printing attribute, not condition (condition stays out of scope). Derived from the printing at add time, never hand-set                                       |
| `image`                    | Optional repo path (`images/<card>.jpg`); the generator prefers it over Scryfall art when present                                                                                                                                |
| `language`                 | Optional, defaults to `en`; enum below                                                                                                                                                                                           |
| `owner`                    | Single nickname; one owner per card (no joint shares)                                                                                                                                                                            |
| `uncertain`                | Optional `true` — recorded doubt about a card's printing/language identity; valid in both files; absent means fine. Pending entries get it by default; cube lines with it render a "?" badge                                     |
| `color_category`           | `w` \| `u` \| `b` \| `r` \| `g` \| `multicolor` \| `colorless` \| `lands` — computed at add time from Scryfall `colors` + `type_line`; a multi-faced card takes its front face's colors (Scryfall omits top-level `colors` when faces differ); never hand-set. Drives grouping and filters                                               |
| `mana_value`               | Scryfall-derived; never hand-set. Drives sorting and grouping                                                                                                                                                                    |
| `mana_cost`                | Scryfall mana cost string, e.g. `{1}{B}` — `""` on costless cards (lands); on double-faced cards the non-empty face costs joined with `//`. Scryfall-derived at add time, never hand-set. Drives mana-pip display on the page     |
| `rarity`                   | Scryfall-derived — `common` \| `uncommon` \| `rare` \| `mythic` \| `special` \| `bonus`; never hand-set                                                                                                                          |
| `type_line`                | Scryfall-derived card type line; drives card-type grouping                                                                                                                                                                       |
| `notes`                    | Optional free text — the pressure valve for anything unmodeled                                                                                                                                                                   |

Language enum — mirrors Scryfall's
[language table](https://scryfall.com/docs/api/languages); the validator
hardcodes these codes:

`en` English · `es` Spanish · `fr` French · `de` German · `it` Italian ·
`pt` Portuguese · `ja` Japanese · `ko` Korean · `ru` Russian ·
`zhs` Simplified Chinese · `zht` Traditional Chinese · `he` Hebrew ·
`la` Latin · `grc` Ancient Greek · `ar` Arabic · `sa` Sanskrit ·
`ph` Phyrexian · `qya` Quenya · `dw` Dwarvish · `tlh` Klingon

Vintage cubes realistically touch `en` plus the ten core translations; the
exotic codes exist because Scryfall archives everything — keep them legal
anyway. Note: store the `lang` code from Scryfall Card objects (`ja`, `zhs`),
not the printed codes on card faces (`jp`, `cs`).

Rules:

- Duplicates are rejected — the cube is singleton.
- No price, condition, or acquired field exists anywhere in the system.

### Pending cards — `pending.jsonl`

Cards that exist but aren't yet in the cube — bought, traded, found, pulled
from another binder — recorded as soon as they enter the pipeline.
**Provenance is irrelevant**: a pending card is just a card awaiting
verification and insertion. A pending entry is a **full card line** — the same
schema as the cube file — because install needs the printing and language as
identified:

- `pending add` resolves the card and exact printing via Scryfall, recording
  the `set`, `collector_number`, and `language` as identified. An ID-only
  entry would lose exactly that: at swap time the flipped line would silently
  keep the proxy's printing and lie about what is owned.
- `status` is always `authentic`; `proxy_style` is forbidden.
- Entries are added `uncertain: true` by default (opt out with `--verified`
  when the card was inspected in person); `pending install` refuses uncertain
  entries unless `--force`.
- `pending verify` clears the flag after the card checks out; `pending reject`
  removes a failed entry in its own commit — the story lives in the commit
  message, the physical card stays outside the system, and a replacement is
  just a fresh `pending add`.
- Pending fields are modifiable at any time — verification usually means
  correcting the recorded printing/language before clearing the flag. Install
  adopts the line's values **as last edited**.
- Singleton is enforced **within each file** — one line per `scryfall_id` in
  `cube.jsonl`, one in `pending.jsonl`. The same card in both files at once
  (proxy held in the cube, authentic waiting in pending) _is_ the upgrade
  state; duplicates within a file are rejected.
- When the card physically enters the cube, one CLI command consumes the
  pending entry in a single commit: it moves the line into `cube.jsonl` —
  flipping the proxy placeholder (overwriting printing and language with the
  pending line's values as last edited) — or inserts it fresh if the card had
  no placeholder.
- Each file stays physically truthful: `cube.jsonl` always mirrors what is
  _in the cube_; `pending.jsonl` mirrors what is _waiting to get in_.

### Set catalog cache — `sets.json`

Scryfall's set catalog is incremental — new sets appear, old ones never
change. The repo carries a committed cache of it (code, name, icon SVG URI
per set):

- Refreshed manually via `cube update-sets` — fits the no-schedule rule;
  cache diffs are additive lines, ledger-friendly.
- The generator uses it for set names and set-symbol icons on the page
  without calling Scryfall per build.
- The validator uses it as an offline existence check for `set` codes.
- Add-time correctness does **not** depend on the cache: `set` codes enter the
  system copied from resolved Scryfall card objects, valid by construction.
  The cache is defense in depth plus display data.

Languages, by contrast, stay a hardcoded enum — that table is frozen at 20
entries; sets grow monthly.

### Data entry — CRUD CLI

A zero-dependency Node CLI (`scripts/cube.mjs`) is the **only** write path:

- `add` — resolves the card against the Scryfall API, auto-fills the
  Scryfall-derived fields (`scryfall_id`, set, collector number, color
  category, mana value, rarity, type line, image), validates the entry,
  inserts in deterministic order.
- `edit` — updates fields on a card in **either file** (printing corrections,
  language, notes, image override, the `uncertain` flag). Keyed by
  `scryfall_id`, which is unique across the system, so the target is
  unambiguous. This is how a pending card gets corrected when inspection
  reveals what it really is.
- `remove` — deletes a card line.
- `list` — queries the cube.
- `update-sets` — refresh `sets.json` from Scryfall's set catalog.
- `pending add` — record a card awaiting verification; Scryfall-resolved full
  line with `status: authentic`, `uncertain: true` by default (`--verified`
  opts out).
- `pending list` — review waiting cards.
- `pending verify` — clear `uncertain` after the card checks out.
- `pending install` — move a pending entry into the cube in one commit: flip
  the proxy placeholder (adopting the recorded printing and language) or
  insert fresh; refuses uncertain entries unless `--force`.
- `pending reject` — remove a failed entry; its story lives in the commit
  message.

The workflow this implies, accepted explicitly: **co-owners touch nothing**.
They report purchases in chat; the developer runs the script, commits, pushes.
The developer is the system's single write path and availability bottleneck.

The concrete command surface, the per-command integrity gates, the
verification lifecycle, and the build spec for `cube.mjs` / `validate.mjs` /
`enrich.mjs` live in [../workflow.md](../workflow.md).

### CI/CD

GitHub Actions, triggered on every push — event-driven only, no schedules:

1. `setup-node` + `pnpm/action-setup` — Node 22 with pnpm store cache
2. `biome check` — lint + format
3. `tsc --noEmit` — type check
4. `vitest run` — serializer determinism, singleton, swap, data-contract tests
5. Validate both JSONL files (schema + per-file singleton checks)
6. Enrich and re-verify changed cards from Scryfall — images, metadata, and a
   cross-check that each changed line's name/set/collector_number still
   resolves to an exact print
7. Generate — both JSONL files → `src/data/`, then `vite build`
8. `wrangler pages deploy dist` — the Cloudflare API token lives in repo
   secrets; if any step above fails, nothing deploys

### Hosting

Cloudflare Pages, free tier, `*.pages.dev` public URL, deployed by CI via
`wrangler pages deploy`.

### The page

Behavior parity with Moxfield's cube page — the useful parts of its view
styles, sorting, and grouping, minus price. Nothing silently assumed: the full
specification lives in
[../page-spec/spec.md](../page-spec/spec.md), with a parity checklist in
[../page-spec/moxfield-parity.md](../page-spec/moxfield-parity.md). Every
behavioral claim there cites captured evidence from the live deck page,
inventoried in
[moxfield-reference.md](moxfield-reference.md).

- Built with SolidJS + Vite + TypeScript; cube and pending data are build-time
  imported from `src/data/` — no runtime fetch, no loading states.
- Image grid of the full cube. Card images **hotlink Scryfall's CDN**
  (permitted use; same practice as CubeCobra) — the generator derives each URL
  straight from `scryfall_id`:
  `https://cards.scryfall.io/{version}/front/{id[0]}/{id[1]}/{id}.jpg`
  (grid renders `small`, detail/hover renders `normal`). No image URLs are
  stored and none are fetched at build time — the URLs are immutable, so
  browsers cache them for ~a year after first load. The `image` override wins
  when present and is served from Cloudflare Pages' own CDN. Images lazy-load.
- Limitation: URL derivation covers single-faced cards only (a DFC's back face
  needs the API). Irrelevant for a vintage cube; the `image` override handles
  it if one ever arrives.
- Per-card badges: owner nickname, a PROXY tag only on proxy lines (styled by
  `proxy_style`; authentic tiles show no status badge — the default needs no
  label), language when non-English, and a "?" badge on cards flagged
  `uncertain`. Foil lines (`foil: true`) additionally carry the foil overlay
  on the standard card image — a translucent rainbow gradient with
  `mix-blend-mode: color-dodge` (the same technique Moxfield uses; no
  separate foil scans). The gradient shifts on a keyframe animation by
  default, freezes to a fixed diagonal under `prefers-reduced-motion`, and
  supports `data-foiling="static" | "off"` on the root element for a future
  settings toggle.
- Search and filters: color category, owner, status (+ faithful/custom
  sub-filter), language, uncertain-only toggle; substring search across name,
  owner, and notes. The table view is a flat sortable/filterable datagrid
  built on TanStack Table with TanStack Virtual row virtualization (only
  viewport rows render; the view owns its scroll container); view modes,
  grouping, and sorting are specified in
  [../page-spec/spec.md](../page-spec/spec.md).
- A small "incoming" strip rendering `pending.jsonl` — cards waiting to be
  checked and inserted, uncertain ones visibly marked.
- No prices render anywhere.

### Tech stack

**Scripts and CLI** — plain Node 22 `.mjs` ES modules, deliberately
zero-dependency: stdlib `fetch`, `fs/promises`, `node:util.parseArgs`. No
build step — scripts run directly with `node scripts/…`. Deterministic JSONL
comes from pre-sorted keys and `JSON.stringify`.

**Site** — SolidJS 2.0 + Vite + TypeScript (`@solidjs/vite-plugin`; the HTML
shell lives in `src/Document.tsx`, replacing `index.html`). The generator
emits `src/data/cube.json` and `src/data/pending.json`; the app **build-time
imports** them, so the deployed bundle is atomic — page and data can never
disagree. Solid signals drive the filter/search state.

**Styling** — Tailwind CSS v4 (CSS-first) with a semantic token layer: one
`@theme` block in `src/App.css` publishes the palette under shadcn/solid-ui
names so copy-pasted components resolve their utilities unedited. The
canonical token source is [tokens.json](tokens.json), with
[../../src/tokens.css](../../src/tokens.css) as its CSS projection and the
`@theme` bridge; see Part 2 for the full foundation. `cn()` (`clsx` +
`tailwind-merge`) and `class-variance-authority` are preinstalled for
component variants. (This section previously described CSS Modules; the merged
scaffold is Tailwind v4, and this document was corrected during the design.md
merge.)

**Contract** — TS types in `src/` define the data shape; a vitest fixture
test runs a sample `cube.jsonl` through the generator and asserts output
conformance, so the JS generator and the TS app cannot drift apart silently.

**Quality** — Biome (lint + format, one config for TS and `.mjs` alike);
vitest (serializer determinism, singleton checks, swap logic, data contract);
`tsc --noEmit` in CI — with TypeScript the types _are_ the contract, so they
get enforced (Vite/esbuild strip types without checking).

**Packaging** — one root `package.json` with `"type": "module"`; pnpm; Node
22 pinned via `engines` and `packageManager`.

## Planned repo layout

```
ledger/                     # the ledger — tracked in git
  cube.jsonl                # cards in the cube
  pending.jsonl             # intake queue — cards waiting to be verified and inserted
  sets.json                 # cached Scryfall set catalog — refreshed by `cube update-sets`
package.json               # root manifest — "type": "module", Node 22, pnpm
scripts/
  cube.mjs                 # CLI — add/edit/remove/list/update-sets + pending add/list/install
  validate.mjs             # schema + per-file singleton checks
  enrich.mjs               # Scryfall enrichment + re-verification of changed lines
  generate.mjs             # both JSONL files → src/data/ JSON for the app
src/                       # SolidJS + Vite + TypeScript app
tests/                     # vitest — serializer, singleton, swap, data-contract tests
.github/workflows/deploy.yml
docs/design-system/        # this document + tokens, components, Moxfield reverse spec
docs/page-spec/            # page spec + Moxfield parity checklist
```

## Open items

- Confirm co-owners can reach `*.pages.dev` from their networks (Cloudflare is
  generally CN-reachable; verify with the actual people).
- ~~Upgrade history is visible via Git log; build a rendered history view only
  if a real need appears.~~ Need confirmed 2026-12-24: two of three owners
  cannot use git. Designed in
  [../workflow.md](../workflow.md) § Change record — commit format, linter,
  and a History view mode on the page.

---

# Part 2 — Design-system foundations

Reverse-engineered from the repository's frontend source. Evidence labels used
throughout: **OBSERVED** (read directly from source), **INFERRED** (derived;
marked), **UNKNOWN** (no evidence; marked). Nothing labeled OBSERVED was
assumed, and nothing inferred is presented as fact.

## Discovery summary

- Stack: Vite 8 + `@solidjs/vite-plugin` (start mode, diagnostics on),
  Tailwind CSS 4.3.5 (CSS-first `@theme`), TypeScript 7, Biome 2.3, vitest 5,
  pnpm 10.33.2, Node ≥ 22.
- Styling: utility classes plus one `@theme` token block in `src/App.css`
  holding 19 semantic color tokens in shadcn/solid-ui naming.
- Components: none extracted. `src/App.tsx` is a placeholder page with one
  inline `<button>`; `src/Document.tsx` is the HTML shell;
  `src/lib/utils.ts` provides `cn()`. `class-variance-authority` is installed
  and unused — reserved for component variants.
- No component CSS, no shadows, no z-index, no breakpoints, no font loading
  exist in project source. Values below come from the token block, the
  placeholder markup, and — where explicitly labeled — Tailwind v4 framework
  defaults the product renders with today.
- The superseded `docs/design.md` described styling as CSS Modules; that
  claim was stale and is corrected in Part 1 § Tech stack.

## A. Typography

One font family, three composed treatments, no webfont loading.

- Family: Tailwind v4 default sans stack (`ui-sans-serif, system-ui, ...`) —
  **INFERRED** (framework default; no `font-family` declaration and no font
  links in `src/Document.tsx`).
- Loading strategy: none. System fonts only. **OBSERVED** (absence).
- Responsive typography: none. Sizes are fixed at all viewports. **OBSERVED**
  (absence of any responsive type utilities).
- Text transform: none anywhere. **OBSERVED** (absence).

| Token                             | Font size      | Line height   | Weight | Letter spacing | Usage                                                              |
| --------------------------------- | -------------- | ------------- | ------ | -------------- | ------------------------------------------------------------------ |
| `semantic.typography.display`     | 2.25rem (36px) | 2.5rem (40px) | 700    | -0.025em       | Page title (`h1`) — OBSERVED (`text-4xl font-bold tracking-tight`) |
| `semantic.typography.body`        | 1rem (16px)    | 1.5rem (24px) | 400    | normal         | Default copy — OBSERVED (base styles)                              |
| `semantic.typography.body-medium` | 1rem (16px)    | 1.5rem (24px) | 500    | normal         | Control labels — OBSERVED (`font-medium` on the button)            |

All other scale steps: **UNKNOWN** — only two font sizes render in the entire
product. A modular scale is a decision to make when real UI lands, not now.

## B. Color system & contrast

Two themes. Dark is the default (**OBSERVED**). A light theme was designed on
operator request (2026-12-22): its mappings live in `tokens.json` under
`themes.light` and in [../../src/tokens.css](../../src/tokens.css) as a
`[data-theme="light"]` block, wired into the app via ThemeToggle. Light values
are **INFERRED** — designed for this system, present in no source file; six
new primitives back them (`warm.100–400`, `amber.700`, `stone.600`). Both
themes remap the semantic tier only; primitives never change meaning between
themes.

Wiring: `src/tokens.css` is imported by `src/App.css`;
`data-theme="light"` on the root element selects the light palette
(ThemeToggle writes `localStorage` and falls back to `prefers-color-scheme`
via an inline probe in `Document.tsx`). The `@theme` bridge in tokens.css
reads the semantic variables, so utilities
like `bg-background` follow the theme automatically.

### Semantic palette

| Semantic token                             | Dark (default) | Light     | App.css alias                        | Role                                          |
| ------------------------------------------ | -------------- | --------- | ------------------------------------ | --------------------------------------------- |
| `semantic.color.bg.canvas`                 | `#14120f`      | `#f5f4f0` | `--color-background`                 | Page canvas                                   |
| `semantic.color.bg.surface`                | `#201d18`      | `#ece9e2` | `--color-card`, `--color-popover`    | Cards, popovers                               |
| `semantic.color.bg.raised`                 | `#2e2a23`      | `#ded9cd` | `--color-secondary`, `--color-muted` | Chips, muted panels                           |
| `semantic.color.bg.active`                 | `#3a352d`      | `#cec7b6` | `--color-accent`                     | Hover/active surface                          |
| `semantic.color.text.primary`              | `#f5f4f0`      | `#14120f` | `--color-foreground` (+5 aliases)    | Default text                                  |
| `semantic.color.text.secondary`            | `#a8a29e`      | `#57534e` | `--color-muted-foreground`           | Captions, secondary labels                    |
| `semantic.color.text.on-accent`            | `#14120f`      | `#14120f` | `--color-primary-foreground`         | Text on amber (unchanged)                     |
| `semantic.color.action.primary.bg`         | `#d9a441`      | `#a98033` | `--color-primary`                    | The one accent action                         |
| `semantic.color.feedback.destructive.bg`   | `#b3492f`      | `#b3492f` | `--color-destructive`                | Destructive (unchanged)                       |
| `semantic.color.feedback.destructive.text` | `#f5f4f0`      | `#f5f4f0` | `--color-destructive-foreground`     | Text on rust (unchanged)                      |
| `semantic.color.border.subtle`             | `#3a352d`      | `#a39a86` | `--color-border`, `--color-input`    | Borders (decorative)                          |
| `semantic.color.focus.ring`                | `#d9a441`      | `#a98033` | `--color-ring`                       | Focus (declared, unreferenced — see findings) |

Dark values OBSERVED from `src/App.css`; light values INFERRED (designed). The
light accent uses a darkened amber (`amber.700 #a98033`, derived from the
observed `amber.500`) because raw `#d9a441` on the light canvas fails the 3:1
UI threshold at 1.94:1; the darkened step passes at 3.28:1 while keeping its
dark label at 5.18:1.

### Contrast matrix

Computed with WCAG 2.1 relative luminance by the validation script
(`ds-validate.mjs`, runnable:
`node ds-validate.mjs tokens.json ../../src/tokens.css`).
Evidence: dark values OBSERVED, light values INFERRED (designed); ratios
computed. Every pair below passes WCAG AA at its required threshold; only the
miss columns are flagged.

Dark theme (default):

| Foreground                  | Background                |   Ratio | AA (4.5:1)        | AAA (7:1) | Result        |
| --------------------------- | ------------------------- | ------: | ----------------- | --------- | ------------- |
| `text.primary`              | `bg.canvas`               | 16.99:1 | pass              | pass      | OK            |
| `text.primary`              | `bg.surface`              | 15.26:1 | pass              | pass      | OK            |
| `text.primary`              | `bg.raised`               | 12.97:1 | pass              | pass      | OK            |
| `text.primary`              | `bg.active`               | 11.05:1 | pass              | pass      | OK            |
| `text.secondary`            | `bg.canvas`               |  7.41:1 | pass              | pass      | OK            |
| `text.secondary`            | `bg.surface`              |  6.66:1 | pass              | fail      | OK (AA)       |
| `text.secondary`            | `bg.raised`               |  5.66:1 | pass              | fail      | OK (AA)       |
| `text.secondary`            | `bg.active`               |  4.82:1 | pass              | fail      | OK (AA)       |
| `text.on-accent`            | `action.primary.bg`       |  8.31:1 | pass              | pass      | OK            |
| `feedback.destructive.text` | `feedback.destructive.bg` |  4.88:1 | pass              | fail      | OK (AA)       |
| `action.primary.bg`         | `bg.canvas`               |  8.31:1 | pass (3:1 UI)     | —         | OK            |
| `action.primary.bg`         | `bg.surface`              |  7.47:1 | pass (3:1 UI)     | —         | OK            |
| `border.subtle`             | `bg.canvas`               |  1.54:1 | **fail** (3:1 UI) | —         | **VIOLATION** |
| `border.subtle`             | `bg.surface`              |  1.38:1 | **fail** (3:1 UI) | —         | **VIOLATION** |
| `focus.ring`                | `bg.canvas`               |  8.31:1 | pass (3:1 UI)     | —         | OK            |

Light theme:

| Foreground                  | Background                |   Ratio | AA (4.5:1)        | AAA (7:1) | Result        |
| --------------------------- | ------------------------- | ------: | ----------------- | --------- | ------------- |
| `text.primary`              | `bg.canvas`               | 16.99:1 | pass              | pass      | OK            |
| `text.primary`              | `bg.surface`              | 15.42:1 | pass              | pass      | OK            |
| `text.primary`              | `bg.raised`               | 13.28:1 | pass              | pass      | OK            |
| `text.primary`              | `bg.active`               | 11.10:1 | pass              | pass      | OK            |
| `text.secondary`            | `bg.canvas`               |  6.93:1 | pass              | fail      | OK (AA)       |
| `text.secondary`            | `bg.surface`              |  6.29:1 | pass              | fail      | OK (AA)       |
| `text.secondary`            | `bg.raised`               |  5.42:1 | pass              | fail      | OK (AA)       |
| `text.secondary`            | `bg.active`               |  4.53:1 | pass              | fail      | OK (AA)       |
| `text.on-accent`            | `action.primary.bg`       |  5.18:1 | pass              | fail      | OK (AA)       |
| `feedback.destructive.text` | `feedback.destructive.bg` |  4.88:1 | pass              | fail      | OK (AA)       |
| `action.primary.bg`         | `bg.canvas`               |  3.28:1 | pass (3:1 UI)     | —         | OK            |
| `feedback.destructive.bg`   | `bg.canvas`               |  4.88:1 | pass (3:1 UI)     | —         | OK            |
| `border.subtle`             | `bg.canvas`               |  2.54:1 | **fail** (3:1 UI) | —         | **VIOLATION** |
| `border.subtle`             | `bg.surface`              |  2.30:1 | **fail** (3:1 UI) | —         | **VIOLATION** |
| `focus.ring`                | `bg.canvas`               |  3.28:1 | pass (3:1 UI)     | —         | OK            |

Findings:

1. **`border.subtle` fails WCAG 1.4.11 in both themes** for UI-component
   boundaries (dark 1.38–1.54:1, light 2.30–2.54:1 against a 3:1 requirement).
   Decorative separators may keep it; input borders, card outlines, or any
   boundary a user needs to perceive must not. No bordered component exists
   yet (the placeholder uses no borders), so nothing is non-compliant today —
   but the token is not safe for form controls in either theme. Migration
   option: a `border.strong` primitive dark enough to pass on both grounds,
   keeping `border.subtle` for decoration.
2. **`semantic.color.focus.ring` is declared but unreferenced by the app.**
   The placeholder button's focus outline uses Tailwind's `outline-2`, which
   falls back to `currentColor` — effectively `text.primary` (16.99:1 on both
   canvases, passes). `tokens.css` records the observed behavior as
   `component.button.focus.outline.color`. Migrating the outline to the ring
   token would pass in both themes (dark 8.31:1, light 3.28:1) and would tie
   the focus indicator to the accent system; that is a recommendation, not a
   change made here.
3. Secondary text passes AA on every surface in both themes and AAA only on
   the canvas. Acceptable for captions; do not set body copy in
   `text.secondary`.
4. **The accent is theme-specific by design.** `amber.500` (dark) and
   `amber.700` (light) are both valid UI accents on their own canvas, but
   amber must never be used as text or the sole marking color on the light
   theme's light surfaces (1.94:1). Filled buttons and the darkened ring are
   the sanctioned forms.
5. The dark-text-on-destructive pairing (3.48:1 in light) is not a composed
   combination in any component — the destructive fill always carries
   `feedback.destructive.text` (4.88:1). Do not set `text.primary` directly on
   destructive backgrounds.

## C. Layout & responsive system

- No container widths, no grid columns, no gutters are defined in source.
  **OBSERVED** (absence). The placeholder centers a single column
  (`flex min-h-screen flex-col items-center justify-center`).
- Spacing sits on Tailwind v4's dynamic scale, base `--spacing: 0.25rem`
  (**INFERRED** — framework default, unoverridden). Observed steps:
  `space.2` 0.5rem, `space.3` 0.75rem, `space.6` 1.5rem. The 4px grid holds
  for every observed value.
- Target layout (2-column grid at 390 px widening to ~8 columns, toolbar,
  datagrid) is specified in
  [../page-spec/spec.md](../page-spec/spec.md) and is **planned, not built**.

### Breakpoints

No project overrides exist. The labels below map to Tailwind v4's default
`min-width` breakpoints — **INFERRED** defaults the product currently renders
with, not project decisions:

| Label | Value          | Source                      |
| ----- | -------------- | --------------------------- |
| `sm`  | 40rem (640px)  | INFERRED (Tailwind default) |
| `md`  | 48rem (768px)  | INFERRED (Tailwind default) |
| `lg`  | 64rem (1024px) | INFERRED (Tailwind default) |
| `xl`  | 80rem (1280px) | INFERRED (Tailwind default) |

The page spec's phone target (390 px) sits below `sm`; its layout claims are
written against raw widths, not breakpoint labels.

## D. Elevation & z-index

Nothing in the source sets a shadow or a z-index. **OBSERVED** (absence). The
visual model is flat: depth comes from surface steps
(`bg.canvas` → `bg.surface` → `bg.raised` → `bg.active`), not from shadows,
and hover feedback is an opacity dip, not a lift.

No overlay, modal, popover, or tooltip exists yet. When they do, adopt a named
layer scale instead of ad-hoc values. Proposed scale, entirely **INFERRED**:

| Layer      | z-index | Treatment                     |
| ---------- | ------- | ----------------------------- |
| `base`     | 0       | Page content                  |
| `raised`   | 10      | Sticky toolbar                |
| `sticky`   | 20      | Table headers                 |
| `dropdown` | 30      | Menus, selects                |
| `popover`  | 40      | Detail panel, filter popovers |
| `modal`    | 50      | Dialogs                       |
| `toast`    | 60      | Transient notices             |
| `tooltip`  | 70      | Hover hints                   |

Borders come from `border.subtle`; overlay scrims have no token yet
(**UNKNOWN** — decide when the first overlay lands).

## E. Motion & animation

One transition exists: the placeholder button's `transition-opacity`
(`hover:opacity-90`). **OBSERVED**. Tailwind v4 gives it a 150ms duration and
`cubic-bezier(0.4, 0, 0.2, 1)` ease — **INFERRED** (framework default, no
override).

- Interaction pattern: feedback by opacity dip toward the background, never by
  color swap or shadow. **OBSERVED** convention.
- Loading animations: none exist. **OBSERVED** (absence). The page is
  build-time-rendered with no runtime fetch, so none may ever be needed.
- Modal/dropdown transitions: no modals or dropdowns exist. **UNKNOWN**.

`prefers-reduced-motion` is not handled. **OBSERVED** gap. With exactly one
opacity transition the exposure is minimal, but the first real component pass
should add a global reduced-motion guard. Recommended, not implemented here.

Proposed duration tokens, entirely **INFERRED**: `fast` 100ms (hovers, small
state flips), `normal` 150ms (current default, keep), `slow` 250ms (overlay
enter/exit). Adopt only when a second animation appears.

## F. Design principles

Recurring decisions visible in the source:

1. **Roles over values.** Components reference semantic names; the palette
   lives in one `@theme` block; retheming is a one-file edit. **OBSERVED**
   (App.css header comment and structure).
2. **Flat surfaces.** No shadows anywhere; hierarchy comes from four
   background steps. Depth is a color choice, not a blur. **OBSERVED**.
3. **One accent.** Amber `#d9a441` is the only saturated color — actions and
   focus share it; everything else is warm neutrals plus rust for destructive.
   **OBSERVED**.
4. **Opacity-based interaction feedback.** Hover dims the element 10% toward
   the background. No color swaps for hover states. **OBSERVED**.
5. **shadcn/solid-ui compatibility.** Token names match the convention so
   copy-pasted components resolve their utilities unedited; `cn()` +
   `tailwind-merge` + `class-variance-authority` are preinstalled for the
   variant system such components expect. **OBSERVED**.
6. **Accessibility-forward defaults.** Semantic HTML (`button type="button"`,
   single `h1`, `lang="en"`), visible 2px focus outline with 2px offset, dark
   palette passing AA everywhere and AAA for primary text. **OBSERVED**, with
   the two gaps §B records (border contrast, unreferenced ring token).
