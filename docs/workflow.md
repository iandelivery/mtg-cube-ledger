# Cube ledger workflow — intake, CRUD, integrity, verification

Operational design for how cards enter and change the ledger. It expands the
settled decisions in [design-system/DESIGN.md](design-system/DESIGN.md)
(§ Source of truth, § Data model, § Pending cards, § Data entry — CRUD CLI)
into the concrete command surface, the integrity gates each command enforces,
and the verification lifecycle. Nothing here overrides DESIGN.md; where this
document makes a new call it says so.

Status: **design, not built.** `scripts/generate.mjs` exists; `cube.mjs`,
`validate.mjs`, and `enrich.mjs` do not. This document is the build spec for
them.

## The system in one paragraph

`ledger/cube.jsonl` and `ledger/pending.jsonl` are the only truth. The CLI
(`scripts/cube.mjs`) is the only write path. Every write resolves against
Scryfall, passes the integrity gates, rewrites the affected file
atomically in deterministic order, and lands as one git commit whose message
carries the story. CI re-validates everything on every push and blocks
deployment on any failure. Co-owners never touch the repo; they report in
chat, the developer runs commands.

## Card lifecycle

```
             pending add                pending verify          pending install
  chat ──▶ [pending, uncertain] ──▶ [pending, verified] ──▶ [cube]   (swap or insert)
                │                        (re-resolve)             ▲
                │ pending reject                                  │ cube add
                ▼                                                 │ (already in hand)
             [gone, story in commit]  ────────────────────────────┘
  cube edit / cube remove act on cube lines at any time.
```

- **pending add** — card acquired, not yet inspected. Full line from Scryfall,
  `status: authentic`, `uncertain: true` unless `--verified`.
- **pending verify** — the physical card checked out. Re-resolves the recorded
  `set + collector_number + language` against Scryfall as part of verifying,
  then clears `uncertain`.
- **pending install** — the card physically enters the cube. One commit moves
  the line into `cube.jsonl`; if the same `scryfall_id` already holds a proxy
  placeholder in the cube, the placeholder is overwritten with the pending
  line's printing and language (the upgrade swap). Refuses `uncertain`
  entries without `--force`.
- **pending reject** — the card failed inspection. Removed in its own commit;
  the reason lives in the commit message. A replacement is a fresh
  `pending add`.
- **cube add** — a card already in hand and verified (rediscovery, directly
  owned). Full gate run, inserted in deterministic order.
- **cube edit** — corrections on a cube line (printing, language, notes,
  image, flags). Printing-field edits re-resolve and re-derive.
- **cube remove** — deletes a cube line. Requires `--yes`.

## Command surface

Zero-dependency Node `.mjs`, stdlib `node:util.parseArgs`, `fs/promises`,
`fetch` — same stack rules as DESIGN.md § Tech stack. All commands print the
line diff they produced (`+`/`-`/`~` per field) and exit non-zero on any gate
failure with the gate named. No command ever writes a partially valid file.

```
cube add "<name>" [--set SET --collector N | --id <scryfall_id>]
                  [--status proxy --proxy-style faithful|custom]
                  [--lang CODE] [--owner NAME] [--foil] [--notes TEXT]
                  [--image PATH] [--yes]
cube edit <scryfall_id> [--set SET --collector N] [--lang CODE]
                  [--status STATUS [--proxy-style STYLE]] [--foil true|false]
                  [--owner NAME] [--notes TEXT] [--image PATH]
cube remove <scryfall_id> --yes
cube list [--owner O] [--status S] [--color C] [--set SET] [--lang L]
          [--uncertain] [--format table|count|jsonl]
cube verify [--changed] [--all] [--offline]
cube update-sets
pending add "<name>" [same resolution flags as cube add] [--verified] [--notes TEXT]
pending edit <scryfall_id> [same edit fields]
pending verify <scryfall_id>
pending reject <scryfall_id> --reason TEXT
pending install <scryfall_id> [--force]
pending list [--uncertain] [--owner O]
```

Two properties of this surface worth pinning:

- **`cube edit` is status-agnostic, in both directions.** It works on
  authentic and proxy lines alike. Upgrade to proxy
  (`--status proxy --proxy-style faithful`) requires the style in the same
  command — a half-flipped line would fail the schema gate, so the CLI
  refuses it up front. Downgrade to authentic (`--status authentic`) drops
  the stored `proxy_style` as part of the edit. Both are ordinary gate-run
  edits: the ledger records what is physically in the cube, and the commit
  message carries the story.
- **`cube list` is the evolvable surface.** It is read-only and sits entirely
  outside the write path — no gates, no serialization, no commit — so filters
  and output shapes can change freely in the future without touching anything
  that guards the ledger. `--format jsonl` is the stable machine contract
  (one line per card, ledger schema); scripts and CI should consume that
  format, leaving the human-facing table and flags free to reshape.

Convenience keys: every command that takes a card key also accepts
`<name>` and resolves it first; ambiguity fails with the candidate list.
`scryfall_id` is always the unambiguous form for scripts and CI.

## Integrity gates

Every command runs the gates in order and aborts on the first failure. The
file on disk is untouched until all gates pass (temp file + atomic rename).

| #  | Gate                    | What it enforces                                                                                                                                                                                        | Fails on                                                                                                                                                                                        |
| -- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1 | **Exact-print resolution** | `set + collector_number + language` must resolve to exactly one Scryfall card (`GET /cards/set/{set}/{number}/{lang}`); name-based adds resolve via search first                                          | Unknown printing, wrong collector number, language the printing doesn't exist in. Name matching zero or multiple cards → candidate list printed, non-zero exit, no write                            |
| G2 | **Derived-field re-derivation** | `color_category`, `mana_value`, `mana_cost`, `rarity`, `type_line` are recomputed from the resolved card object on every write; stored values must equal the recomputed ones                              | Hand-edited ledger lines, drifted derivations. `foil: true` is also checked against the printing's `finishes` (no foil flag on a non-foil printing)                                                 |
| G3 | **Schema**              | Field types, enums (`status`, `proxy_style`, `color_category`, `rarity`, language table), forbidden combos (`proxy_style` on authentic, any pending line carrying `status: proxy`)                          | Malformed lines, hand-edits that violate the model                                                                                                                                                  |
| G4 | **Singleton**           | One line per `scryfall_id` **within each file**. The same id in both files is the legal upgrade state, not a duplicate                                                                                    | Duplicate lines within a file                                                                                                                                                                       |
| G5 | **Lifecycle**           | Pending lines: always `authentic`, no `proxy_style`, `uncertain` default true. `pending install` refuses `uncertain` without `--force`. `pending reject` only touches pending lines                          | Installing an uninspected card, rejecting a cube line through the pending path                                                                                                                      |
| G6 | **Set catalog**         | Every `set` code exists in `ledger/sets.json` (offline defense in depth; add-time correctness comes from G1, not this)                                                                                     | Set codes missing from the cache (fix: `cube update-sets`)                                                                                                                                          |
| G7 | **Deterministic serialization** | The rewritten file is byte-identical to what `scripts/generate.mjs` round-trip produces: sorted keys, lines ordered by `(color_category, name)`                                                            | Any non-determinism; guarantees every git diff is a clean one-line-per-card change                                                                                                                  |
| G8 | **Image override exists** | `image` paths must exist on disk under `images/`                                                                                                                                                        | Typos in the override, deleted files                                                                                                                                                                |

`cube verify` runs G2–G8 across the whole ledger (or `--changed`: only lines
touched since the merge-base with `main`, the CI mode). `--offline` runs
everything except the Scryfall re-resolution inside G2's drift check, using
the set cache for G6.

## Scryfall API discipline

- Identity headers on every call (`User-Agent`, `Accept`) — the API rejects
  requests without them (verified during the mana-symbol work).
- Exact-print lookups: `/cards/set/{set}/{collector_number}/{lang}`; name
  search: `/cards/search?q=!"name"&unique=prints`, then filter by language.
- Rate limit: sequential calls with a small sleep (default 100 ms) in
  multi-card operations (`verify --all` over ~500 lines ≈ 1–2 minutes).
- Network failures are loud: no silent fallback to stale data. `--offline` is
  the explicit degraded mode and only for checks the cache can cover.
- `HTTPS_PROXY` respected (curl fallback if bare fetch ignores it — the
  pattern already proven in `scripts/generate-mana-symbols.mjs`).

## Verification workflow narratives

The actual day-to-day workflow, one block per story:

**A. Purchase intake.** Co-owner reports a purchase in chat. Developer runs
`pending add "Cabal Ritual"` → Scryfall resolves the printing, line lands in
`pending.jsonl` with `uncertain: true`, commit
`pending: add Cabal Ritual (tor, awaiting verification)`. The card is now in
the system before it is trusted — the pending strip on the page shows it.

**B. Inspection and correction.** Holding the card, the developer finds it is
the Japanese printing: `pending edit <id> --lang ja` (G1 re-resolves; G2
re-derives), then `pending verify <id>` — which re-resolves one more time and
clears the flag. One commit, or two if the correction and the verification
are distinct events.

**C. Physical install.** The card goes into the binder:
`pending install <id>`. The line moves to `cube.jsonl` in one commit. If a
proxy placeholder with the same id holds the slot, it is overwritten with the
verified printing and language — the upgrade swap. If the pending line is
still `uncertain`, install refuses (G5) unless `--force`.

**D. Failed verification.** `pending reject <id> --reason "wrong card, kept
as trade stock"` — the line is removed, the reason is the commit message, the
physical card stays outside the system.

**E. Rediscovery, already in hand.** A card pulled from another binder goes
straight in: `cube add "Zuran Orb" --owner ian --verified`. Full gate run,
inserted in `(color_category, name)` order, one commit.

**F. Proxy upgrade swap.** Covered by C — it is install's placeholder branch,
not a separate command.

**G. Cube correction.** A cube line turns out mis-recorded — wrong printing,
wrong language, or the wrong status in either direction: an "authentic" that
is really a proxy (`cube edit <id> --status proxy --proxy-style faithful`),
or a proxy holding a slot whose authentic is already in hand with no pending
entry (`cube edit <id> --status authentic`). Printing and language fixes use
the same command: `cube edit <id> --set mh2 --collector 183 --lang en`. G1 +
G2 re-resolve and re-derive; the old line is replaced; the story is the
commit.

**H. Removal.** `cube remove <id> --yes`. If the card has a pending upgrade
waiting, remove prints a warning (the pending line survives; it will insert
fresh at install) — recorded here as a decision: warn, don't block.

**I. Catalog refresh.** `cube update-sets` — additive-only diff to
`ledger/sets.json`, one commit. Run when a new set enters the cube, not on a
schedule (no-cron rule).

**J. Continuous audit.** Every push runs CI: `validate.mjs` (G3, G4, G7 on
both files), generator idempotence (re-run produce byte-identical
`src/data/`), and `enrich.mjs --changed` (G1 + G2 re-resolution of every line
changed since the merge-base). Deployment is blocked on any failure — bad
data can never reach the page.

## Atomicity and the git story

- One command = one logical change = one commit. The CLI writes the file;
  the developer (or a `--commit` convenience later) commits. The commit
  message is the provenance record — DESIGN.md: git history is the ledger.
- Atomic write: temp file in the same directory, re-validated after write,
  then `rename()`. A crash mid-command leaves the ledger untouched.
- Concurrent edits are out of scope by design: the developer is the single
  write path (DESIGN.md § Data entry). Git is the merge arbiter if two
  machines ever diverge; JSONL line-level merges plus re-running `cube
  verify` resolve.

## Error shape

```
error [G1 exact-print] no Scryfall card for tor 51 (en)
       ↳ did you mean: tor 51 (en) — Cabal Ritual exists as 51a?
exit 1
```

Gate tag + human message + hint + non-zero exit. Exit codes: 1 resolution,
2 validation, 3 lifecycle conflict, 4 network. File never written on any of
them.

## Change record — commit format, lint, and the history page

Git history is the ledger's audit trail (DESIGN.md § Source of truth), but a
trail nobody can filter or read outside git is wasted on this trio: two owners
will never open a terminal. Three pieces make the record a first-class
product: a parseable commit format, a linter that enforces it, and a history
page on the deployed site.

### Commit format

Conventional-Commits compatible — same `type(scope): subject` grammar the
repo already lints — with `ledger` as the type and the lifecycle action as
the scope:

```
ledger(<action>): <Card Name> [<set> #<collector>][; <free summary>]

<optional free-text body>

<structured trailers>
```

Action enum (the scope): `add`, `edit`, `remove`, `pending-add`,
`pending-edit`, `pending-verify`, `pending-reject`, `pending-install`,
`update-sets`, `audit`, `import`.

Examples:

```
ledger(pending-add): Cabal Ritual [tor 51]

Id: 5403b49d-03a7-4cc3-af3c-df098c1c9c2e
Owner: Ryan Ke

ledger(pending-reject): Fblthp [mom 435]; not the printing we bought

Id: <scryfall_id>
Reason: wrong card, kept as trade stock

ledger(pending-install): Cabal Ritual [tor 51]

Id: 5403b49d-03a7-4cc3-af3c-df098c1c9c2e

ledger(import): initial cube import

Count: 539
Card: Animate Dead [pd3 16]
Card: Archon of Cruelty [mh2 75]
...
```

Trailer grammar: `Key: value` lines at the end of the body. `Id:` names the
card (mandatory on single-card actions), `Owner:` records the owning nickname
when set or changed, `Reason:` is mandatory on `pending-reject` and optional
elsewhere, `Count:`/`Card:` lines appear only in bulk (`import`) commits.
Filterable dimensions fall out of the grammar: action from the scope, file
from the diff itself, card from `Id:`, owner from `Owner:`, story from
`Reason:` and the body.

### The squash-merge conflict, resolved

This repo lands PRs by squash merge — ten ledger commands on a branch would
collapse into one PR-titled commit and the per-card record would be gone.
Rule: **PRs that touch `ledger/` merge with merge or rebase, never squash.**
The commits arrive individually; CI still gates the PR before the merge. A
squash of a ledger PR is caught after the fact by the linter on `main`
(unparseable ledger commit → red CI) and by the history generator, which
hard-fails the build on any ledger commit it cannot parse — a broken record
can never reach the page.

### Linter

`scripts/lint-ledger-commits.mjs` — zero-dependency, same stack rules. Two
modes:

- **Single message** (local hook): validates one commit message file —
  type/scope in the enum, subject grammar `Name [set #cn]`, mandatory
  trailers per action, enum values legal. Wired as a plain git hook via
  `git config core.hooksPath .githooks` (no husky; one-line setup noted in
  the README).
- **Range** (CI): validates every commit that touches `ledger/*.jsonl` in
  the pushed range — the backstop that also catches squash-merged ledger
  PRs on `main`.

Failure output names the rule and shows the offending line, same error
discipline as the CLI gates.

### History page

- **Build**: `scripts/generate.mjs` grows a history step. It runs
  `git log` over `ledger/*.jsonl` (CI checkout uses `fetch-depth: 0`),
  parses each commit with the linter's grammar (shared parser module — the
  linter and the generator cannot drift), and emits `src/data/history.json`:
  `{ sha, date, action, cards: [{name, set, collector_number}], owner?,
  reason?, summary }`. Bulk commits emit one grouped entry with `cards: []`
  expanded per `Card:` line.
- **Pairing with ledger commits is by construction.** `history.json` is a
  gitignored build artifact with no writer of its own — it is regenerated
  from the ledger commits themselves, from the same checkout as the cube
  payload, at the same instant. A ledger commit is the only input that can
  change it; neither file can move without the other. Two generator guards
  turn that reasoning into a check that blocks deploy:
  - **Shallow-clone refusal** — `git rev-parse --is-shallow-repository`
    must be false before the history step runs; a shallow checkout would
    silently truncate `git log` and ship a partial record.
  - **Completeness invariant** — every `scryfall_id` in both ledger files
    must appear in at least one parsed history entry (the initial
    `ledger(import)` commit's `Card:` lines cover pre-format cards). A
    dropped, misparsed, or format-violating ledger commit fails the build.
- **UI**: third view mode — **History** — in the toolbar next to Grid and
  Table. Reverse-chronological list; each row renders date, action badge,
  card name (opens the existing detail drawer), `[set #cn]`, owner, and the
  reason/summary text. Filters reuse the existing Select/FilterPopover
  patterns: action, owner, free-text search across card names and summaries.
  A count badge in the toolbar mirrors the Incoming pattern.
- **Volume**: the 539-card import plus steady-state ops is a few hundred KB
  of JSON — build-time imported like the rest of the payload, no runtime
  fetch.

This retires the DESIGN.md open item "build a rendered history view only if
a real need appears" — the need is stated: two of three owners cannot use
git, and pending rejects explicitly park their story in commit messages.

### Sequencing

The commit format applies from the first CLI commit. The linter lands with
it (linting your own output is cheap). The history page lands once real
ledger commits exist to render — order: CLI + linter, then the page.

## Test plan (vitest, matching the existing suite style)

1. Serializer round-trip (exists, extends to pending).
2. Singleton + upgrade-state acceptance: same id in both files passes, dup
   in one file fails.
3. Swap logic: install over a proxy placeholder adopts the pending line's
   printing and language; fresh insert without a placeholder.
4. Gate units with a stubbed resolver: G2 drift rejection, foil-on-nonfoil
   rejection, pending-with-proxy-style rejection, uncertain install refusal
   and `--force` override.
5. Data contract (exists): generated JSON shape matches `src/types.ts`.

## Open decisions (recommendations attached)

1. **Owner validation** — free-form nickname (recommended: typo cost is a
   filter miss; a fixed list adds maintenance) vs a known-owners constant.
2. **Name-based `cube add`** — bare name allowed when Scryfall search yields
   exactly one printing; otherwise require `--set/--collector` and print
   candidates (recommended).
3. **`verify --all` cadence** — CI runs `--changed` only; `--all` is a manual
   quarterly ritual (recommended: full re-resolution of ~500 lines costs
   1–2 minutes of Scryfall calls; monthly would also be fine).
4. **`--commit` flag** — have the CLI run `git commit` itself per command
   (convenient, couples the CLI to git) vs developer commits manually
   (recommended at first: keeps the tool pure; add the flag once the
   workflow feels stable).
5. **Ledger PR merge method** — merge or rebase, never squash (recommended:
   required for any PR touching `ledger/`, enforced after the fact by the
   commit linter on `main` and by the history generator's hard fail).
