# Page Specification

Standalone spec for the cube page. Origin: "Moxfield's look" — replaced by this
document so nothing is silently assumed. Parity goal: **same view styles,
sorting, and grouping as Moxfield's cube page — minus price everywhere.**

## Stack context

- SolidJS + Vite + TypeScript; single page, no routing.
- Data is build-time imported: `cube.json`, `pending.json`, `sets.json`
  (generated from the repo's JSONL files and set cache).
- Card images hotlink Scryfall's CDN, derived from `scryfall_id`; the `image`
  override wins when present.
- **The page is read-only.** Every mutation flows through the CLI; there is no
  edit UI.

## Data consumed

Schema fields: `name · scryfall_id · set · collector_number · status ·
proxy_style · image · language · owner · uncertain · notes · color_category ·
mana_value · rarity · type_line`.

`sets.json` provides set names and icon SVG URIs. `pending.json` feeds the
incoming strip.

The four organizing fields (`color_category`, `mana_value`, `rarity`,
`type_line`) are Scryfall-derived at add time and never hand-set. They exist
because view parity requires them and none are derivable from `scryfall_id`.

## View modes

Three, mirroring Moxfield's cube page.

### Grid (default)

- Responsive image grid: 2 columns on a phone, scaling to ~8 on wide desktop
  (CSS `auto-fill` + `minmax`).
- Tile: card image (`small` size) with a compact badge strip overlaid at the
  bottom edge — owner · PROXY tag (styled by `proxy_style`) · language (when
  ≠ `en`) · "?" when `uncertain`.
- Click/tap opens the detail panel: `normal`-size image, set icon + set name +
  collector number, mana value, rarity, type line, language, owner, status,
  notes.

### Table

- Spreadsheet rows. Columns: Name · Set (icon + code) · Collector # · MV ·
  Rarity · Type · Language · Owner · Status · Notes.
- Column-header sorting; row click opens the same detail panel.

### Stack

- Dense list: `art_crop` thumbnail, name, set · #, MV, owner, PROXY tag on one
  line. For scanning the cube fast; same detail panel on click.

## Grouping

Options (selectable, default first): **Color category** · Card type · Rarity ·
Mana value · Set · None.

- Section headers show the section name and a live count; sections are
  collapsible.
- Color category order: W → U → B → R → G → multicolor → colorless → lands.
- Card type: primary type parsed from `type_line` (Creature, Instant, Sorcery,
  Artifact, Enchantment, Land, Planeswalker, other).
- Mana value: integer buckets 0–6 plus "7+".
- Rarity: common → uncommon → rare → mythic → special → bonus.
- Set: by release date from `sets.json`, oldest first.

## Sorting

Within groups, and in ungrouped views. Default: name ascending. Keys: name ·
mana value · rarity · set · color category. Toggle reverses order. Sort keys
requiring killed fields (date added, price) do not exist.

## Filters

Combine with AND:

- Color category: WUBRG + multicolor + colorless + lands checkboxes.
- Owner: multi-select of distinct owners.
- Status: proxy | authentic, with an optional faithful/custom sub-filter.
- Language: multi-select; `en` appears as a choice too.
- Uncertain-only toggle.

## Search

Single box, case-insensitive substring across `name`, `owner`, and `notes`.
ANDs with filters.

## Incoming strip

Top of the page. One compact line per pending card: name · owner · uncertain
marker when flagged. Count shown in the strip header. Data comes from the
build-time-imported `pending.json`.

## Header & counts

- Cube title: single constant in `generate.mjs`.
- Total card count next to the title.
- Per-section counts in group headers; pending count in the strip.

## Performance

- `loading="lazy"` on all card images.
- No list virtualization initially; add only if scrolling janks around ~700
  tiles (nice-to-have).
- Filter/search/view state lives in Solid signals; URL-hash sync is a
  nice-to-have, not required.

## Deliberately absent

- Prices — any view, any column, any setting.
- Condition, acquired dates — killed in schema grilling.
- Quantities — singleton enforced; no count column (a deliberate divergence
  from Moxfield).
- Deck building, playtest, custom categories, private views.
- Any write UI — the page reads; the CLI writes.
