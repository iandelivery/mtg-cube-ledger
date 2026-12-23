import { For } from "solid-js";

const controlClass =
	"h-7 w-full min-w-0 rounded-lg border border-input/60 bg-background px-2 text-xs text-foreground placeholder:text-muted-foreground";

export function FilterTextInput(props: {
	label: string;
	value: string;
	onInput: (value: string) => void;
}) {
	return (
		<input
			type="search"
			aria-label={props.label}
			value={props.value}
			onInput={(e) => props.onInput(e.currentTarget.value)}
			class={controlClass}
		/>
	);
}

export function FilterSelect(props: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	options: { value: string; label: string }[];
}) {
	return (
		<select
			aria-label={props.label}
			value={props.value}
			onChange={(e) => props.onChange(e.currentTarget.value)}
			class={controlClass}
		>
			<option value="">All</option>
			<For each={props.options}>
				{(o) => <option value={o.value}>{o.label}</option>}
			</For>
		</select>
	);
}
