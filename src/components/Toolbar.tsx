import { TextField } from "@kobalte/core/text-field";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { cn } from "../lib/utils";
import type {
	CardLine,
	Filters,
	GroupBy,
	SortDir,
	SortKey,
	ViewMode,
} from "../types";
import { FilterPopover } from "./FilterPopover";
import { ArrowDirection } from "./Icons";
import { Select, type SelectOption } from "./Select";
import { ThemeToggle } from "./ThemeToggle";

const VIEW_OPTIONS: SelectOption[] = [
	{ value: "grid", label: "Grid" },
	{ value: "table", label: "Table" },
];

const GROUP_OPTIONS: SelectOption[] = [
	{ value: "color", label: "Color" },
	{ value: "type", label: "Card type" },
	{ value: "rarity", label: "Rarity" },
	{ value: "mv", label: "Mana value" },
	{ value: "set", label: "Set" },
	{ value: "none", label: "None" },
];

const SORT_OPTIONS: SelectOption[] = [
	{ value: "name", label: "Name" },
	{ value: "mv", label: "Mana value" },
	{ value: "rarity", label: "Rarity" },
	{ value: "set", label: "Set" },
	{ value: "color", label: "Color" },
];

interface ToolbarProps {
	view: ViewMode;
	onView: (v: ViewMode) => void;
	groupBy: GroupBy;
	onGroupBy: (g: GroupBy) => void;
	sortBy: SortKey;
	onSortBy: (s: SortKey) => void;
	sortDir: SortDir;
	onSortDir: (d: SortDir) => void;
	search: string;
	onSearch: (q: string) => void;
	filters: Filters;
	onFilters: (f: Filters) => void;
	allCards: CardLine[];
	incomingCount: number;
	onOpenIncoming: () => void;
}

const searchInput =
	"h-8 rounded-lg border border-input bg-background px-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2";

/** One toolbar per spec § Toolbar. Group/sort controls vanish in the datagrid view. */
export function Toolbar(props: ToolbarProps): JSX.Element {
	const inTable = () => props.view === "table";
	return (
		<div class="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-background px-4 py-2">
			<Select
				options={VIEW_OPTIONS}
				value={props.view}
				onChange={(v) => props.onView(v as ViewMode)}
				ariaLabel="View mode"
			/>
			<Show when={!inTable()}>
				<Select
					options={GROUP_OPTIONS}
					value={props.groupBy}
					onChange={(g) => props.onGroupBy(g as GroupBy)}
					ariaLabel="Group by"
				/>
				<Select
					options={SORT_OPTIONS}
					value={props.sortBy}
					onChange={(s) => props.onSortBy(s as SortKey)}
					ariaLabel="Sort by"
				/>
				<button
					type="button"
					onClick={() =>
						props.onSortDir(props.sortDir === "asc" ? "desc" : "asc")
					}
					aria-label={`Sort direction: ${props.sortDir === "asc" ? "ascending" : "descending"}`}
					class="flex h-8 w-9 items-center justify-center rounded-lg border border-border bg-secondary text-sm text-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
				>
					<ArrowDirection
						descending={props.sortDir === "desc"}
						class="size-4"
					/>
				</button>
			</Show>
			<TextField class={cn("min-w-40 flex-1")}>
				<TextField.Input
					type="search"
					placeholder="Search name, owner, notes"
					aria-label="Search"
					value={props.search}
					onInput={(e) => props.onSearch(e.currentTarget.value)}
					class={cn(searchInput, "w-full")}
				/>
			</TextField>
			<button
				type="button"
				onClick={props.onOpenIncoming}
				class="flex h-8 items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 text-sm text-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
			>
				Incoming
				<span class="rounded-lg bg-primary px-1 text-xs font-medium text-primary-foreground">
					{props.incomingCount}
				</span>
			</button>
			<FilterPopover
				allCards={props.allCards}
				filters={props.filters}
				onChange={props.onFilters}
			/>
			<ThemeToggle />
		</div>
	);
}
