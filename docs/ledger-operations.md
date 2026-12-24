# Ledger operations

The practical guide to maintaining the cube ledger: every command you will
run, what it does, what it prints, and what to do when a gate stops you.
Design rationale lives in [workflow.md](workflow.md) and
[design-system/DESIGN.md](design-system/DESIGN.md); this page is the
day-to-day reference.

## Golden rules

1. **The CLI is the only write path.** Never edit `ledger/*.jsonl` by hand —
   every write re-resolves the card against Scryfall and re-derives its
   fields, which hand edits cannot do.
2. **One command = one commit.** The CLI never commits; it prints the exact
   commit message to paste. Run the command, review the diff it prints,
   `git add ledger/ && git commit` with the printed message.
3. **Every write is gated.** Eight integrity gates run before anything is
   written; on failure nothing changes on disk. See the [error
   decoder](#error-decoder) below.

One-time setup: `git config core.hooksPath .githooks` — activates the local
commit-format hook so a malformed ledger commit message is rejected at
commit time instead of by CI after the push. The hook also diff-pairs the
staged ledger lines against the message, so a folded batch (one commit
touching several cards) is rejected before it exists.

## Task cookbook

### A card was purchased (report in chat → record it)

```sh
pnpm cube pending add "Cabal Ritual"
# ambiguous name? the CLI prints numbered candidates — pick the printing:
pnpm cube pending add "Cabal Ritual" --set tor --collector 51 --lang en
```

The line lands in `pending.jsonl` as `authentic` + `uncertain: true`
(`--verified` if you inspected it in person right now). Paste the printed
`ledger(pending-add): …` commit message.

### The card checked out (inspection passed)

If inspection corrected the recorded printing or language first:

```sh
pnpm cube pending edit <id-or-name> --lang ja        # re-resolves the printing
pnpm cube pending verify <id-or-name>                # re-resolves once more, clears uncertain
```

`verify` on an already-verified line is a no-op (exit 0, no write).

### The card failed inspection

```sh
pnpm cube pending reject <id-or-name> --reason "wrong card, kept as trade stock"
```

`--reason` is mandatory — it becomes the commit message trailer the History
page renders.

### The card physically entered the cube

```sh
pnpm cube pending install <id-or-name>
```

- If a proxy placeholder with the same card already holds the slot: the
  placeholder is **replaced** with the pending line's printing and language
  (the upgrade swap). Owner falls back to the placeholder's owner when the
  pending line has none.
- Otherwise the card inserts fresh.
- Uncertain lines are refused (`exit 3`) unless `--force` — a forced install
  carries `uncertain` onto the cube line, where the "?" badge keeps it
  visible until a `cube edit` clears it.
- Both files are rewritten together as one atomic transaction.

### A card goes straight into the cube (rediscovery, already in hand)

```sh
pnpm cube add "Zuran Orb" --owner ian --yes
# proxies:
pnpm cube add "Archon of Cruelty" --status proxy --proxy-style faithful --owner ian --yes
```

A bare name resolves only when Scryfall has exactly one printing; otherwise
you get the candidate list — pass `--set SET --collector N` (and `--lang` for
non-English printings).

### Correcting a cube card (printing, language, status)

```sh
pnpm cube edit <id-or-name> --set mh2 --collector 183      # printing fix, re-resolves
pnpm cube edit <id-or-name> --lang ja                      # language fix — this is the
                                                           # tool for the known
                                                           # all-en data debt
pnpm cube edit <id-or-name> --status proxy --proxy-style custom   # authentic → proxy
pnpm cube edit <id-or-name> --status authentic                    # proxy → authentic
```

Status rules: `--status proxy` demands `--proxy-style` in the same command;
`--status authentic` drops the stored `proxy_style`. Derived fields
(color category, mana value/cost, rarity, type line, foil) are always
recomputed from Scryfall — never pass them.

### Removing a card

```sh
pnpm cube remove <id-or-name> --yes
```

Warns if a pending upgrade waits for the same card (the pending line
survives and will insert fresh at install).

### Looking things up

```sh
pnpm cube list --owner ian                       # table: name, set#cn, status, lang, owner
pnpm cube list --status proxy --format count     # just the number
pnpm cube list --lang ja --format jsonl          # machine-readable, one line per card
pnpm cube pending list --uncertain               # the intake queue
```

`list` is read-only — safe to run anywhere, no gates, no writes.

## Commit messages

Every mutating command prints the exact message to paste, e.g.:

```
ledger(pending-install): Cabal Ritual [tor #51]

Id: 5403b49d-03a7-4cc3-af3c-df098c1c9c2e
Owner: Ryan Ke
```

Format: `ledger(<action>): <Card Name> [<set> #<cn>][; <summary>]` with
`Id:`/`Owner:`/`Reason:` trailers. Actions: `add`, `edit`, `remove`,
`pending-add`, `pending-edit`, `pending-verify`, `pending-reject`,
`pending-install`, `update-sets`, `audit`, `import`. The History view on the
site renders these; the linter
(`node scripts/lint-ledger-commits.mjs`) rejects malformed ones.

**One commit per card.** Card-acting actions (`add`, `edit`, `remove`, and
the whole `pending` lifecycle) touch exactly one card: the subject names it
and the `Id:` trailer pins it. Changing ten cards means running ten commands
and pasting ten messages — never fold several cards into one commit. The
only multi-card format is `import`, the cardless bulk action: one `Card:`
trailer per card plus the mandatory `Count:`. Clearing a whole intake is
therefore one reject commit per pending line — subject names the card,
`Id:` pins it, `Reason:` explains it. The History page renders every parsed
card as a chip, collapsing past 8 into "+N more".

**Ledger PRs must merge with merge or rebase, never squash** — a squash
collapses the per-card commits into one PR-titled commit and destroys the
record. CI and the history generator catch violations after the fact; the
local hook prevents them at commit time.

## Keeping the record healthy

| Command | What it does | When to run |
| --- | --- | --- |
| `node scripts/validate.mjs` | Offline gates only (schema, singleton, set codes, serialization, images) — milliseconds, no network | After any manual git surgery; CI runs it on every push |
| `node scripts/enrich.mjs --offline` | Same local gates through the audit entry point | Quick sanity check |
| `node scripts/enrich.mjs --changed` | Re-resolves lines changed since `origin/main` against Scryfall and re-derives every field | CI runs this on every push; run manually after a batch of edits |
| `node scripts/enrich.mjs --all` | Re-resolves **every** line (~4 min wall, network-bound) | Quarterly ritual, and always after a bulk data migration (e.g. the language sweep) |

Clean output: `audit ok: <mode>, <n> lines, <k> re-resolved, <ms>ms`.

## Error decoder

`error [Gx name] message` + hint, non-zero exit, file untouched. Exit codes:
1 resolution, 2 validation, 3 lifecycle conflict, 4 network.

| Gate | Meaning | What to do |
| --- | --- | --- |
| G1 exact-print | `set + collector_number + lang` doesn't resolve on Scryfall, or a bare name matched several printings | Check scryfall.com for the real printing; retry with `--set/--collector/--lang` |
| G2 derived fields | Stored fields disagree with the resolved card | Let the CLI rewrite the line (any edit re-derives); if it persists on an untouched line, run `enrich --changed` and read the named field |
| G3 schema | Enum/combo violation (e.g. `proxy_style` on authentic) | Only via hand edits — restore the line and use the CLI |
| G4 singleton | Duplicate `scryfall_id` within one file | Should be unreachable via CLI; inspect the file |
| G5 lifecycle | Installing an uncertain line, or the cube twin is already authentic | `pending verify` first, or `--force` when you mean it |
| G6 set catalog | Set code missing from `ledger/sets.json` | Refresh the cache (below) |
| G7 serialization | File bytes are not in canonical order | Hand-edit or merge artifact — restore canonical bytes (the CLI writes canonically) |
| G8 image | An `image:` override path doesn't exist | Fix the path or remove the override |

Shallow-clone note: `enrich --changed/--all` and the build's history step
refuse shallow clones (`fetch the full history first`) — the CI checkouts
already use `fetch-depth: 0`; a local `git fetch --unshallow` fixes a
manually shallow clone.

## Set catalog refresh

`cube update-sets` is designed but **not built yet**. Until it lands, refresh
`ledger/sets.json` by hand only when a card from a brand-new set needs
adding — the file is a cache; G6 is defense in depth, not the source of
truth (add-time correctness comes from Scryfall resolution).

## Where things live

- `ledger/cube.jsonl`, `ledger/pending.jsonl`, `ledger/sets.json` — the data
  (see `CardLine` in `src/types.ts`)
- `scripts/cube.mjs` — the CLI; `scripts/validate.mjs` — offline gates;
  `scripts/enrich.mjs` — the audit; `scripts/lint-ledger-commits.mjs` —
  commit-format linter
- The site's **History** view renders the change record for the co-owners
