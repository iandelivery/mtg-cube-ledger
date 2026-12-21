# Moxfield Parity Checklist

Goal: cube-page parity with Moxfield — same views, sorting, grouping — minus
price. "Same" means behaviorally equivalent, not pixel-identical.

| Feature | Moxfield | This page | Note |
|---|---|---|---|
| Grid view | ✓ | ✓ | image tiles, responsive columns |
| Table view | ✓ | ✓ | minus the price column |
| Stack view | ✓ | ✓ | dense scan list |
| Group: color category | ✓ | ✓ | WUBRG, then multicolor / colorless / lands |
| Group: card type | ✓ | ✓ | primary type parsed from `type_line` |
| Group: mana value | ✓ | ✓ | integer buckets, 7+ |
| Group: rarity | ✓ | ✓ | common → bonus |
| Group: set | ✓ | ✓ | release-date order via `sets.json` |
| Sort: name / MV / rarity / set / color | ✓ | ✓ | within groups |
| Search | name-focused | ✓ | extended: + owner, + notes |
| Filters | color, rarity, set… | ✓ | ours adds owner, status + proxy style, language, uncertain-only |
| Hover/detail view | ✓ | ✓ | tap works on mobile |
| Section collapse | ✓ | ✓ | |
| Price columns & price sorting | ✓ | ✗ | rejected by decision |
| Sort by date added | ✓ | ✗ | inherited from the killed `acquired` field |
| Quantities (count > 1) | ✓ | ✗ | singleton enforced |
| Custom categories | ✓ | ✗ | deferred until a real need appears |
| Deck builder / playtest | ✓ | ✗ | out of scope |
| In-page editing | ✓ | ✗ | page is read-only; the CLI is the only write path |

Divergence summary: no prices, no quantities, no custom categories, no deck
tooling, read-only page. Everything else: parity.
