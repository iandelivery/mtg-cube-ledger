/*
 * Solid 2 binding for @tanstack/virtual-core — the engine of
 * @tanstack/solid-virtual, whose published adapter targets Solid 1.
 * vite.config.ts resolves `@tanstack/solid-virtual` here. Same surface the
 * app uses: createVirtualizer + createWindowVirtualizer over a signal of
 * virtual items and a totalSize signal, with the Solid 2 effect split
 * (tracked reads in compute, writes in the apply phase).
 */

import type {
	Key,
	PartialKeys,
	VirtualItem,
	VirtualizerOptions,
} from "@tanstack/virtual-core";
import {
	elementScroll,
	observeElementOffset,
	observeElementRect,
	observeWindowOffset,
	observeWindowRect,
	Virtualizer,
	windowScroll,
} from "@tanstack/virtual-core";
import * as S from "./tanstack-solid-compat";

export * from "@tanstack/virtual-core";

function createVirtualizerBase<
	TScrollElement extends Element | Window,
	TItemElement extends Element,
	TKey extends Key,
>(
	userOptions: VirtualizerOptions<TScrollElement, TItemElement, TKey>,
): Virtualizer<TScrollElement, TItemElement, TKey> {
	const resolvedOptions = S.merge(userOptions) as VirtualizerOptions<
		TScrollElement,
		TItemElement,
		TKey
	>;
	const instance = new Virtualizer(resolvedOptions);
	const [virtualItems, setVirtualItems] = S.createSignal<
		readonly VirtualItem<TKey>[]
	>(instance.getVirtualItems());
	const [totalSize, setTotalSize] = S.createSignal(instance.getTotalSize());

	const virtualizer = new Proxy(instance, {
		get(target, prop) {
			if (prop === "getVirtualItems") return () => virtualItems();
			if (prop === "getTotalSize") return () => totalSize();
			return Reflect.get(target, prop);
		},
	}) as Virtualizer<TScrollElement, TItemElement, TKey>;

	const sync = (
		inst: Virtualizer<TScrollElement, TItemElement, TKey>,
		isSync: boolean,
	) => {
		inst._willUpdate();
		setVirtualItems(inst.getVirtualItems());
		setTotalSize(inst.getTotalSize());
		userOptions.onChange?.(inst, isSync);
	};

	// Unmount cleanup; observers attach on the options pass below, which runs
	// once the scroll element ref exists and re-runs when reactive options
	// (count, scrollMargin, ...) change — reads in the compute, writes in the
	// apply phase.
	S.onCleanup(() => virtualizer._didMount()());

	S.createEffect(
		() => {
			virtualizer.setOptions(
				S.merge(resolvedOptions, userOptions, {
					onChange: sync,
				}) as VirtualizerOptions<TScrollElement, TItemElement, TKey>,
			);
			instance._willUpdate();
			return null;
		},
		() => {
			setVirtualItems(instance.getVirtualItems());
			setTotalSize(instance.getTotalSize());
			// Under deferred rendering the element can attach before its
			// document has a browsing context (defaultView null), leaving the
			// observers unattached; retry a full attach each frame until the
			// window is live.
			if (instance.scrollElement && !instance.targetWindow) {
				let tries = 0;
				const reattach = () => {
					instance.scrollElement = null;
					instance.targetWindow = null;
					instance._willUpdate();
					setVirtualItems(instance.getVirtualItems());
					setTotalSize(instance.getTotalSize());
					if (!instance.targetWindow && tries++ < 60) {
						requestAnimationFrame(reattach);
					}
				};
				reattach();
			}
		},
	);

	return virtualizer;
}

export function createVirtualizer<
	TScrollElement extends Element,
	TItemElement extends Element,
	TKey extends Key = Key,
>(
	options: PartialKeys<
		VirtualizerOptions<TScrollElement, TItemElement, TKey>,
		"observeElementRect" | "observeElementOffset" | "scrollToFn"
	>,
): Virtualizer<TScrollElement, TItemElement, TKey> {
	return createVirtualizerBase(
		S.merge(
			{
				observeElementRect,
				observeElementOffset,
				scrollToFn: elementScroll,
			},
			options,
		) as VirtualizerOptions<TScrollElement, TItemElement, TKey>,
	);
}

export function createWindowVirtualizer<
	TItemElement extends Element,
	TKey extends Key = Key,
>(
	options: PartialKeys<
		VirtualizerOptions<Window, TItemElement, TKey>,
		| "getScrollElement"
		| "observeElementRect"
		| "observeElementOffset"
		| "scrollToFn"
	>,
): Virtualizer<Window, TItemElement, TKey> {
	return createVirtualizerBase(
		S.merge(
			{
				getScrollElement: () =>
					typeof document !== "undefined" ? window : null,
				observeElementRect: observeWindowRect,
				observeElementOffset: observeWindowOffset,
				scrollToFn: windowScroll,
			},
			options,
		) as VirtualizerOptions<Window, TItemElement, TKey>,
	);
}
