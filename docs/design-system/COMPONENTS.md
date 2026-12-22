# Components — API & States

Every reusable UI element in the repository, plus a registry of the components
[../page-spec/spec.md](../page-spec/spec.md) requires. Evidence labels:
**OBSERVED** (exists in source), **INFERRED** (derived or proposed, marked),
**N/A** (state does not apply). Nothing proposed is presented as existing.

The product uses SolidJS, so prop interfaces are Solid interfaces
(`ParentProps`, `JSX.Element`), not React.

## Existing components

The source contains two shell components, one utility, and one inline button
element that is not yet extracted. That is the complete inventory — the
repository is a scaffold.

### App

- **Purpose:** page shell and route root. **OBSERVED**
- **Source:** `src/App.tsx`
- **Dependencies:** `solid-js` (`createSignal`), `./App.css`
- **Tokens:** `bg.canvas`, `text.primary`, `typography.display`,
  `text.secondary`, `space.control.stack`, `space.control.block`
- **Status:** placeholder. The centered title/caption/button composition is
  scaffold demo content; the cube page described in the page spec replaces it.

Anatomy (OBSERVED):

- `main` — full-viewport flex column, centered (`min-h-screen items-center justify-center`), `bg.canvas` background, `text.primary` color
- `h1` — page title, `typography.display`
- `p` — caption, `text.secondary`, gap `space.control.stack` below the title
- button — see Button below, gap `space.control.block` above it

Props: none. **OBSERVED**

### Document

- **Purpose:** the HTML document shell, picked up by the `src/Document.*`
  convention; renders the full `<html>` element. **OBSERVED**
- **Source:** `src/Document.tsx`
- **Dependencies:** `@solidjs/web` (`HydrationScript`), solid-js `ParentProps`
- **Tokens:** none

Props (OBSERVED):

```typescript
interface DocumentProps extends ParentProps {}
```

| Prop       | Type          | Default | Required | Description                         |
| ---------- | ------------- | ------- | -------- | ----------------------------------- |
| `children` | `JSX.Element` | —       | yes      | App output rendered inside `<body>` |

Accessibility (OBSERVED): `lang="en"` on `<html>`, `charset=utf-8`, viewport
meta, `<title>MTG Cube Ledger</title>`, favicon link. The title is a constant
that `generate.mjs` will own per the page spec.

### cn (utility)

- **Purpose:** conditional class composition with Tailwind conflict
  resolution. **OBSERVED**
- **Source:** `src/lib/utils.ts`
- **Signature:** `cn(...inputs: ClassValue[]): string` — `twMerge(clsx(inputs))`

Every component in this system composes classes through `cn()` so later class
props can override earlier ones without utility conflicts.

### Button

- **Purpose:** the only interactive control in the product. Exists as an
  inline element inside `App`, not an extracted component. **OBSERVED**
- **Source:** `src/App.tsx` (inline)
- **Dependencies:** none
- **Related tokens:** `component.button.*` (all ten)

Anatomy (OBSERVED — one part):

- Root: `<button type="button">` carrying all styling

Observed composition (every class OBSERVED):

| Aspect      | Class / token                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------- |
| Background  | `bg-primary` → `component.button.primary.bg`                                                  |
| Label color | `text-primary-foreground` → `component.button.primary.text`                                   |
| Radius      | `rounded-lg` → `component.button.radius`                                                      |
| Padding     | `px-6 py-3` → `component.button.padding.x/.y`                                                 |
| Label type  | `font-medium` → `component.button.label` (body size, weight 500)                              |
| Transition  | `transition-opacity` (150ms, framework default — INFERRED)                                    |
| Hover       | `hover:opacity-90` → `component.button.hover.opacity`                                         |
| Focus       | `focus-visible:outline-2 focus-visible:outline-offset-2` → `component.button.focus.outline.*` |

Proposed extraction API — **INFERRED**, not implemented; the variant
mechanism assumes the installed `class-variance-authority`:

```typescript
interface ButtonProps {
	variant?: "primary" | "destructive"; // destructive reserved by tokens, no styles yet
	type?: "button" | "submit";
	disabled?: boolean;
	class?: string; // merged via cn()
	onClick?: JSX.EventHandler<HTMLButtonElement, MouseEvent>;
	children: JSX.Element;
}
```

State matrix:

| State         | Background          | Text                  | Border                                | Shadow | Behavior                       | Evidence                                            |
| ------------- | ------------------- | --------------------- | ------------------------------------- | ------ | ------------------------------ | --------------------------------------------------- |
| Default       | `button.primary.bg` | `button.primary.text` | none                                  | none   | —                              | OBSERVED                                            |
| Hover         | unchanged           | unchanged             | none                                  | none   | opacity 0.9 (150ms)            | OBSERVED                                            |
| Active        | unchanged           | unchanged             | none                                  | none   | unchanged                      | OBSERVED (no active style)                          |
| Focus-visible | unchanged           | unchanged             | 2px outline, offset 2px, currentColor | none   | visible focus ring             | OBSERVED (color is currentColor — see DESIGN.md §B) |
| Disabled      | N/A                 | N/A                   | N/A                                   | N/A    | not implemented                | —                                                   |
| Loading       | N/A                 | N/A                   | N/A                                   | N/A    | not implemented                | —                                                   |
| Error         | N/A                 | N/A                   | N/A                                   | N/A    | read-only page; no forms exist | —                                                   |

Accessibility (OBSERVED): native `<button>` semantics — Enter and Space
activate, focusable in DOM order, no ARIA required or present. The visible
focus indicator never leaves the element.

Do / Don't:

**Do**

- Compose new variants through `cn()` + `cva` against `component.button.*`
  tokens.
- Keep the 2px visible focus treatment on every interactive element.
- Give destructive actions the reserved `feedback.destructive` tokens when the
  variant is built, and re-run the contrast check first (4.88:1 passes AA, not
  AAA).

**Don't**

- Add hover color swaps; the system's feedback is opacity-based.
- Introduce shadow lifts; surfaces are flat.
- Reference `primitive.*` values in component code; use semantic or component
  tokens.

## Planned components

Registered from the page spec. None exist in source; each entry names its spec
section. Full state matrices get written when the first is implemented.

| Component       | Purpose                                                         | Spec section     | Key tokens                                                     |
| --------------- | --------------------------------------------------------------- | ---------------- | -------------------------------------------------------------- |
| `Toolbar`       | view-mode, group-by, sort-by, direction, search, filter popover | Toolbar          | `bg.canvas`, `border.subtle`, control spacing                  |
| `Badge`         | tile badges: owner, PROXY (no badge on authentic), language, `?` uncertain | Grid    | `bg.raised`, `text.primary`, `text.secondary`                  |
| `GridTile`      | image tile + badge strip, click opens detail                    | Grid             | `bg.surface`, hover = `interaction.hover-opacity`              |
| `DataGrid`      | flat sortable/filterable table (TanStack Table + Virtual, row-virtualized) | Table   | `border.subtle` ⚠ contrast finding, `bg.secondary` header       |
| `SectionHeader` | group header with live count, collapsible                       | Grouping         | `typography.display` scaled down **UNKNOWN**, `text.secondary` |
| `DetailPanel`   | popover with `normal` image + full card fields                  | Per-card anatomy | `bg.surface`, `border.subtle` ⚠                                |
| `FilterPopover` | AND-combined filter checkboxes/selects                          | Filters          | `bg.surface`, control tokens                                   |
| `IncomingStrip` | pending.jsonl lines, uncertain-marked                           | Counts & stats   | `bg.raised`, `text.secondary`                                  |

Open design decisions for the planned set (recorded, not resolved):

- `SectionHeader` has no observed type treatment — the display style is too
  large for a section row. **UNKNOWN** until designed.
- Every planned component that draws a meaningful boundary with
  `border.subtle` inherits the §B contrast violation; the boundary-color
  decision (§B finding 1) blocks `DataGrid`, `DetailPanel`, and `FilterPopover`.
- No focus-trap requirement exists yet; it applies when `DetailPanel` or
  `FilterPopover` become modal. Until then popovers dismiss on Escape and
  outside click per the spec's read-only model.
