# Moxfield deck page — reverse specification

Facts about Moxfield's deck page, gathered for the cube tracker's page spec. Every
claim carries an evidence id. Evidence kinds:

| Prefix | Meaning                                                                      |
| ------ | ---------------------------------------------------------------------------- |
| `J-nn` | Read from the deck API payload (JSON)                                        |
| `A-nn` | DOM/a11y observation on the live page (selectors, testids, control behavior) |
| `Pn`   | Scripted probe; the capture listed under the probe shows the result          |
| `C`    | Captured observation, recorded inline as text (the screenshots themselves are local-only artifacts, not in the repo) |

Captures are annotated screenshots taken on 2026-12-22 in both auth states. The
screenshots and their callout script stay out of the repo by operator decision —
each `C:` tag below carries a short text description of what the capture shows;
the callout coordinates are not reproducible from the repo alone.

## Provenance

- Deck: "Vintage Cube", <https://moxfield.com/decks/Rg_1dyVp5UuH9oTYBZKspQ>,
  visibility `unlisted` (J-01).
- Captured 2026-12-22, anonymous and authenticated as **ianDelivery**.
- Data extraction: `GET https://api2.moxfield.com/v3/decks/all/Rg_1dyVp5UuH9oTYBZKspQ`
  fetched anonymously through the Clash proxy (127.0.0.1:7897), ~3.5 MB (J-02).
- UI probing: a real Chrome instance driven by bsk (headless browsers fail
  Cloudflare), plus Playwright headed captures for the annotated images.
- During captures the Windows system proxy was enabled (ProxyEnable=1). It was
  restored to off after captures finished.

### Snapshot validity

The deck is a living list; the operators will keep changing it. All claims that
depend on the card list describe the deck **as captured on 2026-12-22**
(payload `lastUpdatedAtUtc` 2026-08-01) and will drift:

- Entry/card counts and distributions (540 entries, finish splits, quantity 1)
- Tag counts and correlations (proxy 296, ready 277, owner counts, proxy∩ready
  35, the untagged and pending card identities)
- Color-section counts, per-card sample values, prices, and footer totals
- The tag lexicon (it lives in `deck.description` and can be reworded)

Structural claims stay valid regardless of the card list: the board shape,
entry/card field inventories, API endpoints, control inventory, probe
behaviors, view modes, and the responsive observations.

To refresh a drifted fact: re-fetch
`GET https://api2.moxfield.com/v3/decks/all/Rg_1dyVp5UuH9oTYBZKspQ` (through
the proxy), re-run the counting, and update the affected J-ids here and in the
page-spec docs that cite them.

## Deck-level fields

All from the v3 payload (J-01 unless noted).

| Field                                      | Value / shape                                                                                                                                                                                                                                                                    |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                       | Deck uuid                                                                                                                                                                                                                                                                        |
| `name`                                     | `Vintage Cube`                                                                                                                                                                                                                                                                   |
| `description`                              | The tag lexicon, quoted verbatim below                                                                                                                                                                                                                                           |
| `format`                                   | `"none"`                                                                                                                                                                                                                                                                         |
| `visibility`                               | `"unlisted"`; `publicId` `Rg_1dyVp5UuH9oTYBZKspQ`; `publicUrl` mirrors the deck URL                                                                                                                                                                                              |
| `authors`                                  | 3 entries: ianDelivery, RRK, Traven; `createdByUser.userName` ianDelivery                                                                                                                                                                                                        |
| `createdAtUtc` / `lastUpdatedAtUtc`        | 2026-03-28 / 2026-08-01                                                                                                                                                                                                                                                          |
| `version`                                  | `0`                                                                                                                                                                                                                                                                              |
| `likeCount` / `viewCount` / `commentCount` | 1 / 55 / 0                                                                                                                                                                                                                                                                       |
| `areCommentsEnabled` / `isShared`          | true / true                                                                                                                                                                                                                                                                      |
| `boards`                                   | Object with 12 keys: `mainboard`, `sideboard`, `maybeboard`, `commanders`, `companions`, `signatureSpells`, `attractions`, `stickers`, `contraptions`, `planes`, `schemes`, `tokens`. Each board is `{ cards: { entryId → entry } }` — an object keyed by entry id, not an array |
| `mainboard.cards`                          | 540 entries; every other board has zero                                                                                                                                                                                                                                          |
| `main`                                     | A full entry object (Mox Pearl, Limited Edition Beta) — the deck's cover card                                                                                                                                                                                                    |
| `colors`                                   | `"WUBRG"`                                                                                                                                                                                                                                                                        |
| `authorTags`                               | The tag store, described below                                                                                                                                                                                                                                                   |
| `hasPrimer` / `enableMultiplePrintings`    | false / false                                                                                                                                                                                                                                                                    |
| `exportId`                                 | GUID                                                                                                                                                                                                                                                                             |

Footer totals observed on the page: `$277,710.76` with Collection Status Off
(C: View options modal capture — Style select listing the six view modes, Group By and Sort By selects, Collection Status radios (Off/Paper/MTGO/Arena), Include Extra Data toggles (mana cost / set symbol / price, "text only"), live layout preview, Cancel/Save — captured 2026-12-22 from the live deck page); `$37,433.16 ($37,394.74 unowned)` with Collection Status
Paper (C: logged-in capture with Collection Status = Paper — footer splits $37,433.16 vs $37,394.74 unowned, owned-in-paper check marks per row, tag groups act as sections (ready (277), custom (17)), Collection selector and Disable Tags controls — captured 2026-12-22 from the live deck page). The page therefore computes the footer from
the collection setting when one is active (P9).

## Entry fields

`boards.mainboard.cards.<entryId>`. Sample values from the Thassa's Oracle entry
(entry id `kqAAx`) (J-03):

| Field                                                                                         | Sample             | Notes                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `quantity`                                                                                    | 1                  | All 540 entries are 1 (J-04)                                                                                                                                                                                                                     |
| `boardType`                                                                                   | `"mainboard"`      |                                                                                                                                                                                                                                                  |
| `finish`                                                                                      | `"nonFoil"`        | Enum observed: `nonFoil` 503, `foil` 34, `etched` 3 (J-04)                                                                                                                                                                                       |
| `isFoil`                                                                                      | false              | true exactly on the 34 foil-finish entries (J-04)                                                                                                                                                                                                |
| `isAlter`                                                                                     | false              | 0 true in this deck                                                                                                                                                                                                                              |
| `isProxy`                                                                                     | false              | 0 true in this deck — the native proxy flag is unused; the team tracks proxies with a tag instead (J-05)                                                                                                                                         |
| `card`                                                                                        | Card object, below |                                                                                                                                                                                                                                                  |
| `useCmcOverride`, `useManaCostOverride`, `useColorIdentityOverride`, `usePrimaryTypeOverride` | true               | true on all 540 entries; no override-value fields exist anywhere in the payload (J-06). The logged-in menu items "Change mana cost", "Change card type", "Exclude from deck color" correspond by name; their exact write behavior was not probed |
| `excludedFromColor`                                                                           | false              | false on all 540 entries (J-06)                                                                                                                                                                                                                  |

## Card fields

`entry.card`. Sample values from the same entry (J-03):

| Field                                                             | Sample                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scryfall_id`                                                     | `f4efd8b0-8ff0-45b5-a9bd-8ec08caebf0e`                                                                                                                                                                                                                                                                                                                      |
| `set` / `set_name`                                                | `pthb` / `Theros Beyond Death Promos`                                                                                                                                                                                                                                                                                                                       |
| `name`                                                            | `Thassa's Oracle`                                                                                                                                                                                                                                                                                                                                           |
| `cn`                                                              | `73p` — the collector number string, not a name; `264` for Mox Pearl in `leb` (J-07)                                                                                                                                                                                                                                                                        |
| `layout`                                                          | `normal`                                                                                                                                                                                                                                                                                                                                                    |
| `cmc`                                                             | 2                                                                                                                                                                                                                                                                                                                                                           |
| `type_line`                                                       | `Creature — Merfolk Wizard`                                                                                                                                                                                                                                                                                                                                 |
| `mana_cost`                                                       | `{U}{U}`                                                                                                                                                                                                                                                                                                                                                    |
| `colors`                                                          | `["U"]`                                                                                                                                                                                                                                                                                                                                                     |
| `rarity`                                                          | `rare`                                                                                                                                                                                                                                                                                                                                                      |
| `lang`                                                            | `en`                                                                                                                                                                                                                                                                                                                                                        |
| `oracle_text`                                                     | Full oracle text                                                                                                                                                                                                                                                                                                                                            |
| `power` / `toughness`                                             | Present on creatures, nullable                                                                                                                                                                                                                                                                                                                              |
| `reserved` / `digital` / `foil` / `nonfoil` / `etched` / `glossy` | Booleans                                                                                                                                                                                                                                                                                                                                                    |
| `frame` / `border_color` / `colorshifted`                         | `1993`, `black`, false on Mox Pearl (J-07)                                                                                                                                                                                                                                                                                                                  |
| `legalities`                                                      | Object keyed by format                                                                                                                                                                                                                                                                                                                                      |
| `prices`                                                          | Vendor price map, below                                                                                                                                                                                                                                                                                                                                     |
| `card_faces`                                                      | Present (empty array on single-faced cards)                                                                                                                                                                                                                                                                                                                 |
| `released_at`                                                     | `1993-10-04` on Mox Pearl                                                                                                                                                                                                                                                                                                                                   |
| Vendor URLs                                                       | `cardHoarderUrl`, `cardKingdomUrl`, `cardKingdomFoilUrl`, `cardMarketUrl`, `tcgPlayerUrl`, `coolStuffIncUrl`, `coolStuffIncFoilUrl`, `cardTraderUrl`, `cardTraderFoilUrl`, `manapool_url`, `starcitygames_url` — all affiliate-tagged deep links (J-08)                                                                                                     |
| Vendor ids                                                        | `cardmarket_id`, `tcgplayer_id`, `cardkingdom_id`, `cardkingdom_foil_id`, `starcitygames_sku`, `starcitygames_foil_sku`                                                                                                                                                                                                                                     |
| Misc                                                              | `artist`, `promo_types`, `set_type`, `reprint`, `acorn`, `image_seq`, `content_warning`, `edhrec_rank`, `isPauperCommander`, `isCovered`, `allRaritiesMask`, `providerPrices`, `isTemporary`, `isToken`, `defaultFinish`, `has_multiple_editions`, `has_arena_legal`, `isArenaLegal`, `latest`, `color_indicator`, `color_identity`, `type`, `uniqueCardId` |

`prices` sample — Thassa's Oracle (J-09):

```
usd 24.34   usd_foil 37.99   eur 16.7    eur_foil 16.95
ck  32.99   ck_foil  39.99   ck_buy 20.5 ck_buy_foil 24.0  ck_buy_qty 5
ct  37.7    ct_foil  48.86   scg 21.84   scg_foil 28.49    scg_qty 0
scg_buy 10.0  scg_foil_buy 18.0  mp 22.4  mp_foil 30.81  mp_qty 11  tix_fb 0.21
```

Vendor keys: `usd` (TCGPlayer market), `eur` (Cardmarket), `ck` (Card Kingdom),
`ct` (Card Trader), `scg` (Star City Games), `mp` (Miniature Market?), `tix_fb`
(cardsphere tix). The `_qty` keys accompany buylist prices.

## Tags

The tag store is the deck-level `authorTags` field: an object keyed by **card
name** (including both faces for DFCs, e.g.
`"Life // Death"`), value an array of tag strings (J-10). The per-card tag
endpoints (`/v1/decks/<internalId>/tags`, `/v1/cards/tags`) return 401
anonymously; the public v3 payload is the only anonymous source of tags (J-11).

539 of the 540 cards carry tags; the one untagged card is Anje's Ravager, and the
logged-in page renders a matching section header, "Untagged Creatures (1)"
(J-10, C: change-details capture, logged in).

Tag counts (J-10):

| Tag                | Count                                               |
| ------------------ | --------------------------------------------------- |
| `proxy`            | 296                                                 |
| `ready`            | 277                                                 |
| `ian`              | 155                                                 |
| `Ryan Ke`          | 60                                                  |
| `traven`           | 39                                                  |
| `not_customizable` | 29                                                  |
| `custom`           | 17                                                  |
| `pending`          | 1                                                   |
| `?`                | 0 — defined in the lexicon, never used in this deck |

The logged-in page agrees with these numbers: the tag-group headers show
proxy 296, custom 17, ready 277, not_customizable 29 (A-01, C:
row-menu capture, signed in), and the MV-0 analysis slice shows chips
PROXY 14 · CUSTOM 5 · READY 8 · RYAN KE 2 · IAN 1 (C: MV-0 analysis capture —
on-curve chance, type and color breakdowns, tag chips, average mana value,
color percentages; captured 2026-12-22).

Correlations measured across the 539 tagged cards (J-10):

- No card carries two owner tags. 254 cards carry exactly one of
  ian / traven / Ryan Ke.
- `proxy` ∩ `ready` = 35 cards: an authentic copy is collected while the proxy
  still holds the deck slot — the upgrade state.
- Every card tagged only `ready` (242 cards) also names an owner; 25 of the 35
  `proxy`+`ready` cards name none; 260 `proxy`-only cards name none. A lone
  `proxy`+`Ryan Ke` card (Orcish Bowmasters) and the lone `pending` card
  (Loch Mare, `Ryan Ke`) complete the owner set.
- `custom` implies `proxy` (all 17). 11 of 15 double-faced keys carry
  `not_customizable`; the 4 exceptions are all `ready`+owner cards. The other 18
  `not_customizable` cards are single-faced planeswalkers plus Hexdrinker and
  The Mightstone and Weakstone — the "special layout" half of the lexicon rule.
- The entry-level `isProxy` field is false on all 540 entries (J-05). The
  `#proxy` tag and the native flag are unrelated in practice.

## API endpoints

| Endpoint                                           | Status        | Notes                                                                 |
| -------------------------------------------------- | ------------- | --------------------------------------------------------------------- |
| `GET api2.moxfield.com/v3/decks/all/{publicId}`    | 200 anonymous | Full deck payload (J-02)                                              |
| `GET api2.moxfield.com/v1/decks/{internalId}/tags` | 401 anonymous | Internal deck id (`gVayn6`) observed in the page's own request (A-02) |
| `GET api2.moxfield.com/v1/cards/tags`              | 401 anonymous | Auth-gated (A-02)                                                     |
| Other guessed version paths                        | 405 / 404     | Not an API surface                                                    |

## Probe ledger

| Probe | Action                                                     | Observed                                                                                                                                             | Capture                                                         |
| ----- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| P1    | Set Sort By = Mana Cost in the table view                  | Sorting happens inside each color section; sections keep the fixed WUBRG + multicolor + colorless + lands order; ties on mana value break by name    | C: mana-sort capture                                            |
| P2    | Switch view mode after changing group/sort                 | The new view renders with the chosen group and sort; the settings persist across view switches                                                       | C: image-grid capture                                           |
| P2b   | Reload the page                                            | Group and sort reset to the defaults (Group By Type, Sort By Name); no persistence beyond the session                                                | C: text-view capture                                            |
| P3    | Look for a section collapse control; click a section caret | No collapse exists. All 575 caret-down glyphs are per-row expand triggers; clicking one opens the row's card image popover, not a section fold       | C: text-view capture                                            |
| P4    | Change group/sort/view and read the URL                    | The URL never changes; no view state is encoded                                                                                                      | A-03                                                            |
| P5    | Open a row popover anonymous, then logged in               | Anonymous: Copy name, View details, Buy/sell. Logged in adds the full menu below                                                                     | C: row-menu captures, anonymous and signed in                   |
| P6    | Look for a search box anonymous                            | None exists anywhere on the page                                                                                                                     | C: header capture                                               |
| P7    | Search-driven filter probe                                 | Not applicable anonymously (no search box); not probed logged in                                                                                     | —                                                               |
| P8    | Inspect the "(1)" and "(16)" sections                      | They are the MV-0 slice of the curve analysis: 1 MV-0 creature (Walking Ballista) and 16 MV-0 artifacts — a stats block, not a card group            | C: MV-0 analysis capture                                        |
| P9    | Set Collection Status = Paper, logged in                   | Every owned row gains a filled check mark; unowned rows gain an info circle; the footer splits into total and unowned; reverting to Off removes both | C: collection-paper capture. Deck left at Off after the probe   |

Logged-in row menu (P5): Change tags (Shift+T), Add last tag (#ian) (Shift+I),
Switch printing (Ctrl+Shift+←/→), More printing options ▸, Add one (Alt+1),
Add more…, Remove (Alt+2), Move to sideboard (Alt+3), Move to considering
(Alt+4), Add to another deck…, Add to wish list, Add to collection,
Set as deck image, Copy name, View details, Buy/sell ▸. The "Change details"
submenu holds the per-card overrides: Change mana cost, Change card type,
Exclude from deck color (C: logged-in capture (ianDelivery) — per-card context menu on Thassa's Oracle: Switch printing, Change tags, Add last tag (#ian), Change details submenu (mana cost / card type / exclude from deck color), Remove, Move to sideboard/considering; per-row prices and collection marks; "Untagged Creatures (1) ~$0.50" section; footer splits total vs unowned — captured 2026-12-22 from the live deck page) — the UI counterparts of
the `use*Override` and `excludedFromColor` entry fields (J-06).

No per-card note surface exists. Notes live in the deck description (this deck's
description is the tag lexicon itself).

The "+N other" affordance never appears in this deck: maybeboard and considering
hold zero cards (J-01).

## Control inventory

Observed DOM and control behavior (A-03, A-04):

- Changing group, sort, or view mode never mutates the URL (A-03).
- Toolbar selects carry `name`/`data-testid`: `deck-view-options-view-mode`,
  `deck-view-options-group-by`, `deck-view-options-sort-by`,
  `deck-view-options-open` (A-04).
- View-mode values: `table`, `condensedTable`, `spoiler`, `visual`, `stacks`,
  `splitStacks`. Confirmed UI labels: "Table" and "Image Stacks"
  (C: View options modal capture — Style select listing the six view modes, Group By and Sort By selects, Collection Status radios (Off/Paper/MTGO/Arena), Include Extra Data toggles (mana cost / set symbol / price, "text only"), live layout preview, Cancel/Save — captured 2026-12-22 from the live deck page); the other labels were not individually captured.
- Sort values: `name`, `manaCost`, `price`, `rarity`, `color`.
- Group-by values were not recorded internally; observed groupings are by color,
  by type, and (with tags present) by type + tag, with untagged cards in their
  own sections (C: image-grid capture grouped by Color — "White (57)" section header with mana icon and collapse caret, full-card tiles flowing left-to-right name-ascending (~7 per row at capture width), featured-card panel tracks hover; C: signed-in row-menu capture — printing switcher, Change tags, one-click re-apply of the last-used tag (#ian), Change details, Remove, Move to sideboard/considering; inline colored tag chips on tagged rows; "Untagged Creatures (1) ~$0.50" grouping; per-row prices — captured 2026-12-22).
- The View options modal (the toolbar's sixth button) holds: Style, Group By,
  Sort By, Collection Status radio (Off / Paper / MTGO / Arena), Include Extra
  Data checkboxes (Mana Cost, Set Symbol, Price), a live preview, and Cancel /
  Save (C: View options modal capture — Style select listing the six view modes, Group By and Sort By selects, Collection Status radios (Off/Paper/MTGO/Arena), Include Extra Data toggles (mana cost / set symbol / price, "text only"), live layout preview, Cancel/Save — captured 2026-12-22 from the live deck page).
- The selects are React-controlled. Setting `el.value` and dispatching a change
  event is silently ignored; only real user-grade select/click events apply.
- At phone width the toolbar selects are hidden; the same settings live in the
  View options modal (`div.modal select[name='viewMode']`). Escape closes the
  modal without applying.
- The "taking longer than expected" loader text is a stale hidden element;
  load-state checks must count rendered sections, not read that text.
- Rotating ad iframes invalidate automation control context (bsk eval errors
  with "control context no longer belongs to current document").

## View modes

Six modes (A-04). Observed behavior:

- **Table** — the default on load: color sections, one row per card, grouped by
  type inside colors, sorted by name (C: text-view capture — three-column
  section list, rows of quantity + name + mana pips + expand chevron, foil dot
  marker, split row rendered with split pips; captured 2026-12-22).
- **Image grid (Visual)** — card images in a grid, sectioned by the active
  group; ~5–6 columns at desktop width (C: image-grid and compact-grid
  captures; captured 2026-12-22).
- **Image Stacks** — sectioned columns of stacked images (C: stacks capture —
  one column per section, cards stacked like a physical pile, hovered card
  expands in place; captured 2026-12-22).
- **Condensed Table, Spoiler, Split Image Stacks** — present in the Style
  select; not captured individually.

Group and sort survive mode switches (P2) and reset on reload (P2b). No URL
state (P4).

Color-section counts, this deck: W 57, U 74, B 71, R 62, G 55, multicolor 63,
colorless 63, lands 95 — total 540 (C: image-grid capture, J-01).

## Row anatomy

Anonymous table row: quantity box, card name, mana cost pips, set symbol, price,
caret (C: text-view capture — three-column section list grouped by Type (Planeswalkers 21, Creatures 215, Sorceries 61, Lands 95), rows of quantity + name + mana pips + expand chevron, foil dot marker, split row "Life // Death" with split pips, featured-card panel with store prices, floating Back to Top, sticky footer — captured 2026-12-22 from the live deck page).

Logged-in additions: inline colored tag chips, an owner avatar circle on rows
with an owner tag (C: change-details capture — the traven and Ryan Ke rows),
collection marks after Collection Status Paper is set (P9), and a drag handle
next to the quantity box.

## Responsive behavior at 390 px

Header stacks vertically; the toolbar's selects collapse into the View options
modal; the text view renders one column; the image grid renders two columns with
a `×1` quantity badge per card; the footer stat bar persists
(C: responsive capture at 390 px (iPhone 13) — two card-tile columns, full-width section header row, quantity badge (x1) on tiles, "540 main deck / 0 sideboard" footer persists — captured 2026-12-22 from the live deck page).

## Tag lexicon (verbatim)

From `deck.description` (J-01), quoted exactly, including spacing:

> Use #proxy for proxies, use #custom for custom printing, use #? for uncertain
> cards. DO NOT overwrite existing tags, use #? instead if trying to solve card
> conflict. Paper card library is the single origin of truth, use tag #ready for
> collected cards,  use #pending for cards that are pending entry. Use
> #not_customizable for cards with special layout and double faced cards.

## Tag → ledger schema mapping

Moxfield tags against the ledger schema in [DESIGN.md](DESIGN.md). Each row shows
its evidence on both sides.

| Moxfield tag                 | Ledger field                                         | Mapping notes                                                                                                                                                                               | Evidence   |
| ---------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `#proxy`                     | `status: proxy`                                      | The tag marks a proxy holding the deck slot. Moxfield's native `isProxy` entry flag is unused here, so the tag — not the flag — is the signal                                               | J-05, J-10 |
| `#custom`                    | `proxy_style: custom`                                | Every `custom` card also carries `proxy`, so the pair maps to one `proxy` line with `proxy_style: custom`. Cards tagged only `proxy` map to `proxy_style: faithful`                         | J-10       |
| `#?`                         | `uncertain: true`                                    | Lexicon defines it for uncertain cards and as the non-destructive conflict marker ("DO NOT overwrite existing tags"). Zero instances in this deck; the rule maps to our pending-verify flow | J-10       |
| `#ready`                     | Line exists in `cube.jsonl` with `status: authentic` | "Collected cards" per the lexicon. The 35 `proxy`+`ready` cards are the upgrade state: same card in both files                                                                              | J-10       |
| `#pending`                   | `pending.jsonl`                                      | The one instance (Loch Mare) is still listed in mainboard — Moxfield keeps a pending card in the deck; our ledger keeps it out of `cube.jsonl`. Deliberate divergence                       | J-10       |
| `#not_customizable`          | `image` override concern                             | Marks cards where a custom printing can't be produced (DFCs, planeswalker layouts). In the ledger the `image` override already handles art substitution; no dedicated field needed          | J-10       |
| `ian` / `traven` / `Ryan Ke` | `owner`                                              | Practice, not lexicon. Exactly one owner per card, matching our single-nickname rule. Owner tags appear on 254 cards                                                                        | J-10, A-01 |

Structural difference worth stating: Moxfield models a deck of slots and tags the
slots; the ledger models physical cards one line each. The tag set translates
cleanly because the lexicon already talks about physical cards ("the single
origin of truth", "collected cards", "pending entry").

## Openness list

Product questions the operator should settle, each with the observed fact and a
recommendation. None of these are resolved silently.

1. **Section collapse.** Moxfield has none (P3); the current spec promised it.
   Recommendation: keep collapse in our page as a deliberate divergence — the
   evidence shows Moxfield users scroll long sections instead, but our sections
   can reach 95 lands and folding is cheap.
2. **URL state.** Moxfield encodes no view state (P4). Recommendation: skip URL
   sync in v1 to match; add later only if the co-owners need shareable views.
3. **View modes.** Moxfield ships six (A-04); the design settles on two
   (grid/table) — the stack view was dropped by operator decision on
   2026-12-22. Recommendation: ship the two settled modes; defer
   condensed table, spoiler, and split stacks until someone asks.
4. **Collection status.** Moxfield's Paper/MTGO/Arena modes drive owned-marks and
   the unowned price split (P9). Prices are out of scope by settled decision.
   Recommendation: no equivalent; record as a divergence.
5. **Owner display.** Moxfield renders an avatar circle per owner tag
   (C: logged-in capture (ianDelivery) — per-card context menu on Thassa's Oracle: Switch printing, Change tags, Add last tag (#ian), Change details submenu (mana cost / card type / exclude from deck color), Remove, Move to sideboard/considering; per-row prices and collection marks; "Untagged Creatures (1) ~$0.50" section; footer splits total vs unowned — captured 2026-12-22 from the live deck page). Recommendation: keep the settled text nickname
   badge; avatars would need an asset pipeline for zero added information.
6. **Tag-based grouping.** Moxfield's logged-in grouping mixes tags into section
   headers ("Untagged Creatures (1)"). Recommendation: do not replicate; our
   grouping stays color/type/mana per the settled design.
7. **Curve analysis.** The MV-0 block is a deck-stats widget (P8). Recommendation:
   skip in v1.
8. **Search.** Anonymous Moxfield has no search (P6). The settled design includes
   search. Recommendation: keep ours — it is a deliberate improvement, and
   parity here would mean removing a feature.
9. **Row menu.** Moxfield's logged-in menu (printing switch, board moves, deck
   image) manages a living deck. Our page is read-only by decision.
   Recommendation: nothing to build; the menu inventory documents what we are
   not replicating.
10. **Per-card notes.** Moxfield shows none; notes live in the deck description.
    The ledger's `notes` field stays; the page renders it only if the operator
    later wants it.
