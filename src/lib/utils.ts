import { type ClassValue, clsx } from "clsx";
import { createEffect, createSignal, onCleanup } from "solid-js";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

/** A signal that follows a source signal, delayed by `ms`, for cheap-to-skip
 * downstream work like filtering. Only the trailing value is emitted; a new
 * source value cancels the pending timer. */
export function createDebounced(source: () => string, ms = 150) {
	const [value, setValue] = createSignal(source());
	let timer: number | undefined;
	createEffect(
		() => source(),
		(v) => {
			clearTimeout(timer);
			timer = setTimeout(() => setValue(v), ms) as unknown as number;
		},
	);
	onCleanup(() => clearTimeout(timer));
	return value;
}
