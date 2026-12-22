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
import {
	ArrowDownWideNarrow,
	ArrowUpDown,
	ArrowUpWideNarrow,
	Folder,
	Inbox,
	LayoutGrid,
} from "./Icons";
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

const DIR_OPTIONS: SelectOption[] = [
	{ value: "asc", label: "Asc" },
	{ value: "desc", label: "Desc" },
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
	"h-8 rounded-lg border border-input/60 bg-background px-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2";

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
				icon={<LayoutGrid class="size-4 text-muted-foreground" />}
			/>
			<Show when={!inTable()}>
				<Select
					options={GROUP_OPTIONS}
					value={props.groupBy}
					onChange={(g) => props.onGroupBy(g as GroupBy)}
					ariaLabel="Group by"
					icon={<Folder class="size-4 text-muted-foreground" />}
				/>
				<Select
					options={SORT_OPTIONS}
					value={props.sortBy}
					onChange={(s) => props.onSortBy(s as SortKey)}
					ariaLabel="Sort by"
					icon={<ArrowUpDown class="size-4 text-muted-foreground" />}
				/>
				<Select
					options={DIR_OPTIONS}
					value={props.sortDir}
					onChange={(d) => props.onSortDir(d as SortDir)}
					ariaLabel="Sort direction"
					icon={
						props.sortDir === "asc" ? (
							<ArrowUpWideNarrow class="size-4 text-muted-foreground" />
						) : (
							<ArrowDownWideNarrow class="size-4 text-muted-foreground" />
						)
					}
				/>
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
				class="flex h-8 items-center gap-1.5 rounded-lg border border-transparent bg-transparent hover:bg-accent px-3 text-sm text-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
			>
				<Inbox class="size-4" />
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
