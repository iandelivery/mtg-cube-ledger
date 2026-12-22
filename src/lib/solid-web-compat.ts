/*
 * Solid 2 compatibility shim for the TanStack solid adapters.
 *
 * @tanstack/solid-table and @tanstack/solid-virtual still import the Solid 1
 * subpaths `solid-js/web` and `solid-js/store`. Solid 2 hosts `createComponent`
 * and the store helpers on the core `solid-js` entry (aliased directly in
 * vite.config.ts) and dropped `memo` entirely, so `solid-js/web` lands here.
 * The `memo` stub is only referenced by FlexRender/createTableHook, which this
 * app does not use — nothing ever calls it.
 */
export { createComponent } from "solid-js";

export const memo =
	(fn: (value: never) => never) => (props: { value: never }) =>
		fn(props.value);
