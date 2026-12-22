# Page Specification

Standalone spec for the cube page. Every behavioral claim carries an evidence id
from [docs/design-system/MOXFIELD-REFERENCE.md](../design-system/MOXFIELD-REFERENCE.md) — the reverse
specification of Moxfield's deck page these claims were tested against. Claims
marked **divergence** intentionally differ from Moxfield; the reference's
openness list records each one for operator sign-off.

Parity goal: **the useful parts of Moxfield's deck page, minus price
everywhere.**

## Data consumed

- Schema fields: `name · scryfall_id · set · collector_number · status ·
  proxy_style · foil · image · language · owner · uncertain · notes ·
  color_category · mana_value · mana_cost · rarity · type_line`.
- `ledger/sets.json` provides set names and icon SVG URIs; `ledger/pending.jsonl`
  feeds the incoming drawer. Both are local, gitignored artifacts consumed by
  `scripts/generate.mjs` into the gitignored `src/data/` the app imports.
- The five organizing fields (`color_category`, `mana_value`, `mana_cost`,
  `rarity`, `type_line`) are Scryfall-derived at add time and never hand-set.
  They exist because view parity requires them and none are derivable from
  `scryfall_id`.
- Ground truth for what a deck payload carries: Moxfield entries hold 12 fields
  (quantity, boardType, finish, isFoil, isAlter, isProxy, card, four
  `use*Override` flags, excludedFromColor) and cards hold ~70 more (J-03, J-08).
  The page consumes only the ledger schema above; everything else (prices,
  vendor URLs, finishes, legalities, oracle text) stays out of `src/data/`.

## Toolbar

- One bar: view-mode select · group-by select · sort-by select · sort-direction
  toggle · search box · filter popover.
- Moxfield's toolbar is the same shape: three selects (testids
  `deck-view-options-view-mode/-group-by/-sort-by`) plus a View options modal
  for extra data toggles (A-04). Ours drops Moxfield's Collection Status radio
  (Off/Paper/MTGO/Arena — C: view-options capture) — collection and price are out of
  scope. **divergence**
- Group and sort survive view-mode switches; both reset to defaults on reload.
  Moxfield behaves the same way (P2, P2b). No URL encoding of toolbar state.
- Group and sort apply immediately; there is no save step. Moxfield's modal
  needs Save; its toolbar selects do not (C: View options modal capture — Style select listing the six view modes, Group By and Sort By selects, Collection Status radios (Off/Paper/MTGO/Arena), Include Extra Data toggles (mana cost / set symbol / price, "text only"), live layout preview, Cancel/Save — captured 2026-12-22 from the live deck page).

## View modes

Moxfield ships six (A-04): `table`, `condensedTable`, `spoiler`, `visual`,
`stacks`, `splitStacks`. This page ships two. **divergence** (deferred:
condensed table, spoiler, split stacks, and the stack view — reference
openness list, item 3).

### Grid (default)

- Responsive image grid: 2 columns at 390 px, scaling to ~8 on wide desktop
  (CSS `auto-fill` + `minmax`). Moxfield renders 2 columns at 390 px
  (C: responsive capture at 390 px (iPhone 13) — two card-tile columns, full-width section header row, quantity badge (x1) on tiles, "540 main deck / 0 sideboard" footer persists — captured 2026-12-22 from the live deck page) and ~5–6 at desktop
  (C: image-grid capture grouped by Color — "White (57)" section header with mana icon and collapse caret, full-card tiles flowing left-to-right name-ascending (~7 per row at capture width), featured-card panel tracks hover — captured 2026-12-22 from the live deck page); ours may exceed its column count — column count is
  not a parity claim.
- Tile: card image (`small`) with a compact badge strip overlaid at the bottom
  edge — owner · PROXY tag when proxy (styled by `proxy_style`; authentic tiles
  carry no status badge) · language (when ≠ `en`) · "?" when `uncertain`.
- Click/tap opens the detail panel: `normal`-size image, set icon + set name +
  collector number, mana value, rarity, type line, language, owner, status,
  notes.
- Claims:
  - Tiles of `foil` lines carry a foil overlay on the standard image: a
    translucent rainbow gradient with `mix-blend-mode`, animated by default
    (gradient position shifts), static under `prefers-reduced-motion`, and
    forceable static/off via `data-foiling` on the root element
    (a future settings toggle).
  - Every tile shows exactly the badges above, never more (compare Moxfield's
    logged-in rows, which add tag chips, owner avatars, collection marks, and
    drag handles — C: change-details capture, logged in; none of those exist on this
    page). **divergence**
  - No tile shows a price, at any width, in any auth-like state. (Moxfield rows
    always carry one, C: text-view capture.)
  - Double-faced cards render their front face via the `image` override; the
    URL-derivation limit covers single-faced cards only
    (design-system/DESIGN.md).

### Table — datagrid

- A flat data grid, not Moxfield's section-grouped table. **divergence** —
  Moxfield's table renders color/type sections with section headers
  (C: text-view capture — three-column section list grouped by Type (Planeswalkers 21, Creatures 215, Sorceries 61, Lands 95), rows of quantity + name + mana pips + expand chevron, foil dot marker, split row "Life // Death" with split pips, featured-card panel with store prices, floating Back to Top, sticky footer — captured 2026-12-22 from the live deck page); the datagrid renders one sortable, filterable row set
  with no sections.
- Built on TanStack Table (sorting + column filters) with TanStack Virtual
  row virtualization: only the rows in the scroll viewport render, so the
  full 539-line ledger scrolls at one row height. The view owns its scroll
  container (the page no longer scrolls the table with it); the header row is
  sticky inside that container.
- Columns: Name · Set (icon + code) · Collector # · MV · Rarity · Type ·
  Language · Owner · Status · Notes. The MV cell renders the mana cost as
  pip symbols (Moxfield/Scryfall style) from `mana_cost`; costless cards show
  a dash. No thumbnail images in the table.
- Column-header click sorts by that column, ascending first, and a second
  click reverses (no sort removal). Name ascending is the default order. The
  toolbar's group-by and sort-by controls have no effect in this view.
- Each column carries a filter control sized to its data: substring input for
  Name, Owner, Notes, Collector #; pick-list for Set, Rarity, Type, Language,
  Status; range for MV. Column filters AND with each other and with the
  toolbar filters and search.
- Row click opens the same detail panel.
- Claims:
  - No price column and no price in any cell (Moxfield's table has a per-row
    price, C: text-view capture).
  - No quantity column (Moxfield has a quantity box per row; the cube is
    singleton, J-04). **divergence**
  - No section headers render in this view, regardless of the toolbar's
    group-by selection.

## Grouping

- Scope: Grid only. The datagrid view is flat and ignores grouping.
- Options (selectable, default first): **Color category** · Card type · Rarity
  · Mana value · Set · None. Default color category. **divergence** — Moxfield
  defaults to Type + Name (P2b).
- Section headers show the section name and a live count. Counts update under
  filters and search.
- Color category order: W → U → B → R → G → multicolor → colorless → lands,
  matching Moxfield's fixed section order (P1).
- Card type: primary type parsed from `type_line`.
- Mana value: integer buckets 0–6 plus "7+".
- Rarity: common → uncommon → rare → mythic → special → bonus.
- Set: by release date from `sets.json`, oldest first.
- Claims:
  - Sorting stays inside sections under every sort key (Moxfield behavior, P1;
    our page adopts it).
  - Mana-value ties break by name ascending (P1).
  - Sections are collapsible. **divergence** — Moxfield has no collapse
    control; all its carets are row expanders (P3). Pending operator sign-off
    via the reference's openness list.
  - No tag-based sections like Moxfield's "Untagged Creatures (1)"
    (C: logged-in capture (ianDelivery) — per-card context menu on Thassa's Oracle: Switch printing, Change tags, Add last tag (#ian), Change details submenu (mana cost / card type / exclude from deck color), Remove, Move to sideboard/considering; per-row prices and collection marks; "Untagged Creatures (1) ~$0.50" section; footer splits total vs unowned — captured 2026-12-22 from the live deck page). Grouping uses only ledger fields.
    **divergence**

## Sorting

- Grid: within groups, and in ungrouped views. Default: name
  ascending. Keys: name · mana value · rarity · set · color category.
  Direction toggle reverses.
- Datagrid: per-column sort only, applied to the whole row set (see Table).
- Claims:
  - Sorting by mana value never leaves a card in the wrong section (P1).
  - No price sort exists — Moxfield's sort select offers `price`
    (A-04); ours omits it. Testable by absence in the select.

## Search

- Single box, case-insensitive substring across `name`, `owner`, and `notes`.
  ANDs with filters.
- **divergence** — anonymous Moxfield has no search box at all (P6). Ours ships
  one because the trio filters by owner.

## Filters

Combine with AND:

- Color category: WUBRG + multicolor + colorless + lands checkboxes.
- Owner: multi-select of distinct owners.
- Status: proxy | authentic, with an optional faithful/custom sub-filter.
- Language: multi-select; `en` appears as a choice too.
- Uncertain-only toggle.

The datagrid adds per-column quick filters (Table section above); both filter
paths AND together.

Moxfield has no filter UI on this page beyond group/sort (P6, P7); filters are
ours. **divergence**

## Per-card anatomy

- Detail panel content: `normal` image, name, mana cost pips, mana value, set
  icon + set name + collector number, rarity, type line, language, owner,
  status (styled by `proxy_style`), `notes` when present. The panel opens as a
  right-side drawer; the incoming queue opens as a left-side drawer.
- Moxfield's per-card popover shows the card image plus Copy name / View
  details / Buy-sell anonymous, and a 15-item management menu logged in (P5).
  This page is read-only; none of the menu items have equivalents.
  **divergence**
- Moxfield carries per-card price and vendor links in the popover and rows
  (J-08, J-09). None render here — see price claim below.

## Counts & stats

- Total card count next to the title; per-section counts in group headers;
  pending count in the strip header.
- **No price string renders anywhere** — no footer totals, no per-row price, no
  price filter. Moxfield's footer shows `$277,710.76` (Collection Off,
  C: view-options capture) and a `$37,433.16 ($37,394.74 unowned)` split under
  Collection Paper (C: collection-paper capture — total vs unowned split with
  owned checks; captured 2026-12-22). Testable claim: the string
  `$` appears nowhere in the rendered page.
- No curve analysis, no MV-0 stats block (Moxfield's "(1)/(16)" sections are
  exactly that — P8). **divergence**
- An incoming strip renders `pending.jsonl`: one compact line per pending card
  — name · owner · uncertain marker — count in the header. Moxfield has no
  pending surface on the deck page (its pending analog, the `#pending` tag,
  keeps the card listed in the deck, J-10). **divergence**

## Header

- Cube title: single constant in `generate.mjs`.
- Moxfield's header carries deck name, authors with avatars, format badge,
  visibility, like/comment counts, and a Buy/Playtest action row
  (C: deck-header capture — purple hero with co-owner credits, "Vintage Cube" title, UNLISTED/NONE visibility badges, tag-lexicon paragraph, social stats row, Playtest/Primer/Share/More/Buy-Sell action bar, featured-card panel, Text/Group/Sort selects, section headers with counts, sticky footer "540 main deck / 0 sideboard" with total price and mana histogram — captured 2026-12-22 from the live deck page). Ours carries the title and count only. **divergence**

## Responsive

- 390 px: grid renders 2 columns with quantity-free tiles; the toolbar selects
  collapse into a compact control (modal or popover — implementation free);
  the table scrolls horizontally; the footer count persists.
- Moxfield at 390 px: header stacks, toolbar selects hide into the View options
  modal, text view renders one column, image grid renders two columns with ×1
  badges, footer persists (C: responsive capture at 390 px (iPhone 13) — two card-tile columns, full-width section header row, quantity badge (x1) on tiles, "540 main deck / 0 sideboard" footer persists — captured 2026-12-22 from the live deck page).

## Performance

- `loading="lazy"` on all card images.
- No list virtualization initially; add only if scrolling janks around ~700
  tiles.
- Filter/search/view state lives in Solid signals; URL-hash sync is a
  nice-to-have, not required (consistent with P4: Moxfield encodes no state
  either).

## Deliberately absent

- **Prices** — any view, any column, any setting. Testable: `$` never renders.
- Condition, acquired dates — killed in schema grilling.
- Quantities — singleton enforced (J-04 shows Moxfield's 540 entries are all
  quantity 1 anyway).
- Deck building, playtest, custom categories, private views, in-page editing
  (Moxfield's logged-in menu, P5, is the full inventory of what we do not
  build).
- Collection status and owned-marks (P9) — prices are the only thing they
  affect on the page.
