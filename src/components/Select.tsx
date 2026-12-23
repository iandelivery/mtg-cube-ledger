import { Select as KSelect } from "@kobalte/core/select";
import { cn } from "../lib/utils";
import { ChevronDown } from "./Icons";

export interface SelectOption {
	value: string;
	label: string;
	/** Compact form shown on the trigger once selected; options keep the full label. */
	short?: string;
}

interface SelectProps {
	options: SelectOption[];
	value: string;
	onChange: (value: string) => void;
	ariaLabel: string;
	class?: string;
}

const itemClass =
	"relative cursor-default whitespace-nowrap rounded-lg py-1.5 pl-6 pr-2 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[selected]:font-medium";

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
			placeholder="All"
			itemComponent={(itemProps) => (
				<KSelect.Item item={itemProps.item} class={itemClass}>
					<KSelect.ItemIndicator class="absolute left-1.5 top-1/2 -translate-y-1/2">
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
					"flex h-8 w-full items-center justify-between gap-1 rounded-lg border border-border/60 bg-background px-2 text-sm text-foreground",
					"transition-opacity hover:bg-accent",
					"data-[expanded]:bg-accent",
				)}
			>
				<KSelect.Value aria-label={props.ariaLabel} class="min-w-0 truncate">
					{selected()?.short ?? selected()?.label ?? ""}
				</KSelect.Value>
				<ChevronDown class="size-3.5 shrink-0 text-muted-foreground" />
			</KSelect.Trigger>
			<KSelect.Portal>
				<KSelect.Content class="z-30 -mt-px max-h-[min(16rem,60vh)] min-w-36 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-none">
					<KSelect.Listbox />
				</KSelect.Content>
			</KSelect.Portal>
		</KSelect>
	);
}
