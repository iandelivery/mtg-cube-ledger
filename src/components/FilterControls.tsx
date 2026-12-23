import { createEffect, createSignal } from "solid-js";
import { createDebounced } from "../lib/utils";
import { Select } from "./Select";

const inputClass =
	"h-7 w-full min-w-0 rounded-lg border border-input/60 bg-background px-2 text-xs text-foreground placeholder:text-muted-foreground";

/** Header text filter. Emits debounced so typing doesn't refilter every key. */
export function FilterTextInput(props: {
	label: string;
	value: string;
	onInput: (value: string) => void;
}) {
	const [text, setText] = createSignal(props.value);
	const debounced = createDebounced(text);
	createEffect(
		() => props.value,
		(v) => {
			setText(v);
		},
	);
	let last = props.value;
	createEffect(
		() => debounced(),
		(v) => {
			if (v !== last) {
				last = v;
				props.onInput(v);
			}
		},
	);
	return (
		<input
			type="search"
			aria-label={props.label}
			value={text()}
			onInput={(e) => setText(e.currentTarget.value)}
			class={inputClass}
		/>
	);
}

/** Header enum filter, rendered by the same Select as the toolbar's. */
export function FilterSelect(props: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	options: { value: string; label: string }[];
}) {
	return (
		<Select
			ariaLabel={props.label}
			value={props.value}
			onChange={props.onChange}
			options={[{ value: "", label: "All" }, ...props.options]}
		/>
	);
}
