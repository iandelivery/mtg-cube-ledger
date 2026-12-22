import { Select as KSelect } from "@kobalte/core/select";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { cn } from "../lib/utils";
import { ChevronDown } from "./Icons";

export interface SelectOption {
	value: string;
	label: string;
}

interface SelectProps {
	options: SelectOption[];
	value: string;
	onChange: (value: string) => void;
	ariaLabel: string;
	icon?: JSX.Element;
	class?: string;
}

const itemClass =
	"cursor-default rounded-lg px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[selected]:font-medium";

/**
 * Toolbar select on the Kobalte Select primitive. Trigger and items reference
 * semantic tokens only; states come from Kobalte data-* attributes.
 */
export function Select(props: SelectProps) {
	const selected = () => props.options.find((o) => o.value === props.value);
	return (
		<KSelect
			options={props.options}
			value={selected()}
			optionValue={(o) => o.value}
			onChange={(v) => v && props.onChange(v.value)}
			itemComponent={(itemProps) => (
				<KSelect.Item item={itemProps.item} class={itemClass}>
					<KSelect.ItemIndicator class="pr-1">
						<span class="block size-1.5 rounded-full bg-primary" />
					</KSelect.ItemIndicator>
					{itemProps.item.rawValue.label}
				</KSelect.Item>
			)}
			class={props.class}
		>
			<KSelect.Trigger
				aria-label={props.ariaLabel}
				class={cn(
					"flex h-8 min-w-28 items-center gap-1 rounded-lg border border-border/60 bg-secondary px-3 text-sm text-foreground",
					"transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2",
					"data-[expanded]:bg-accent",
				)}
			>
				<Show when={props.icon}>
					<span class="text-muted-foreground">{props.icon}</span>
				</Show>
				<KSelect.Value aria-label={props.ariaLabel}>
					{selected()?.label ?? ""}
				</KSelect.Value>
				<ChevronDown class="size-3.5 text-muted-foreground" />
			</KSelect.Trigger>
			<KSelect.Portal>
				<KSelect.Content class="z-30 min-w-36 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-none">
					<KSelect.Listbox />
				</KSelect.Content>
			</KSelect.Portal>
		</KSelect>
	);
}
