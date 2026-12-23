/*
 * Solid 2 compatibility layer for @tanstack/solid-table.
 * The adapter targets Solid 1 and imports primitives that Solid 2 renamed or
 * removed. vite.config.ts intercepts `solid-js` / `solid-js/store` imports from
 * @tanstack modules only (a resolveId plugin) and routes them here; app code
 * keeps using solid-js directly.
 *
 * Mappings:
 *   mergeProps     -> merge (renamed in Solid 2)
 *   createComputed -> createRenderEffect (tracked compute, no-op apply)
 *   batch          -> flush (defer notifications until fn completes)
 *   observable     -> reimplemented on createEffect, Solid 1 semantics
 *                     (change-only emissions, root-per-subscription)
 */
import * as S from "solid-js";

export * from "solid-js";

export const mergeProps = S.merge;

/*
 * Solid 2 dropped splitProps. Rebuild it with accessor properties so each
 * partition stays reactive (reads track through the original props) and
 * supports enumeration, spread, and delete like the Solid 1 version.
 */
export const splitProps = (
	props: Record<string, unknown>,
	...keyLists: string[][]
): Record<string, unknown>[] => {
	const partition = (include: (key: string) => boolean) => {
		const out: Record<string, unknown> = {};
		for (const key of Object.keys(props)) {
			if (!include(key)) continue;
			Object.defineProperty(out, key, {
				enumerable: true,
				configurable: true,
				get: () => props[key],
			});
		}
		return out;
	};
	const pickedSet = new Set(keyLists.flat());
	const picked = keyLists.map((keys) => partition((k) => keys.includes(k)));
	return [...picked, partition((k) => !pickedSet.has(k))];
};

/*
 * The adapter writes its state atoms from inside its option-sync computation
 * (createTable's createComputed -> setOptions); Solid 2 forbids reactive
 * writes in owned scopes unless the signal opts in. Only @tanstack modules
 * resolve `solid-js` to this file, so the opt-in is scoped to the adapter.
 */
export const createSignal = ((
	value: unknown,
	options?: Record<string, unknown>,
) =>
	S.createSignal(
		value as never,
		{
			...options,
			ownedWrite: true,
		} as never,
	)) as unknown as typeof S.createSignal;

export const createComputed = (fn: () => unknown) =>
	S.createRenderEffect(fn as () => never, () => {});

/*
 * Solid 2 contexts are themselves the provider component (callable with
 * {value, children}); the `.Provider` member is gone. Alias it so libraries
 * rendering <Context.Provider> keep working.
 */
export const createContext = ((defaultValue?: unknown) => {
	const ctx = S.createContext(defaultValue);
	return Object.assign(ctx, { Provider: ctx });
}) as typeof S.createContext;

export const batch = <T>(fn: () => T): T => {
	const result = fn();
	// Let queued effects flush on the scheduler's own microtask. A forced
	// synchronous flush here runs inside the component render that created
	// the table, which drags already-queued third-party effects (Kobalte's
	// list-state init) into an owned scope — Solid 2 dev diagnostics treat
	// that as a halt-worthy defect and blank the page. Signal values are
	// already set by the time fn returns, so callers reading state after a
	// batch still see the updated values.
	queueMicrotask(() => S.flush());
	return result;
};

export const observable = (value: () => unknown) => ({
	subscribe(observer: (v: unknown) => void) {
		let init = true;
		let dispose: (() => void) | undefined;
		S.createRoot((d) => {
			dispose = d;
			S.createEffect(
				() => value(),
				(v) => {
					if (!init) S.untrack(() => observer(v));
					init = false;
				},
			);
		});
		return {
			unsubscribe() {
				dispose?.();
			},
		};
	},
});
