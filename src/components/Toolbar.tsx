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
import { Inbox } from "./Icons";
import { Select, type SelectOption } from "./Select";
import { ThemeToggle } from "./ThemeToggle";

const VIEW_OPTIONS: SelectOption[] = [
	{ value: "grid", label: "Grid" },
	{ value: "table", label: "Table" },
	{ value: "history", label: "History" },
];

const GROUP_OPTIONS: SelectOption[] = [
	{ value: "color", label: "Color" },
	{ value: "type", label: "Type" },
	{ value: "rarity", label: "Rarity" },
	{ value: "mv", label: "MV" },
	{ value: "set", label: "Set" },
	{ value: "none", label: "None" },
];

const SORT_OPTIONS: SelectOption[] = [
	{ value: "name", label: "Name" },
	{ value: "mv", label: "MV" },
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
	"h-8 rounded-lg border border-input/60 bg-background px-2 text-sm text-foreground placeholder:text-muted-foreground";

/** One toolbar per spec § Toolbar. Group/sort controls are grid-only; the
 * card search and filters hide in the history view, which filters itself. */
export function Toolbar(props: ToolbarProps): JSX.Element {
	const showGridControls = () => props.view === "grid";
	const cardScoped = () => props.view !== "history";
	return (
		<div class="sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-background px-3 py-2 after:absolute after:inset-x-0 after:top-full after:h-px after:bg-border">
			<div
				class={cn(
					"flex gap-1.5",
					showGridControls() ? "min-w-[21rem] flex-1" : undefined,
				)}
			>
				<Select
					options={VIEW_OPTIONS}
					value={props.view}
					onChange={(v) => props.onView(v as ViewMode)}
					ariaLabel="View mode"
					class="w-20 flex-none"
				/>
				<Show when={showGridControls()}>
					<Select
						options={GROUP_OPTIONS}
						value={props.groupBy}
						onChange={(g) => props.onGroupBy(g as GroupBy)}
						ariaLabel="Group by"
						class="min-w-0 flex-1"
					/>
					<Select
						options={SORT_OPTIONS}
						value={props.sortBy}
						onChange={(s) => props.onSortBy(s as SortKey)}
						ariaLabel="Sort by"
						class="min-w-0 flex-1"
					/>
					<Select
						options={DIR_OPTIONS}
						value={props.sortDir}
						onChange={(d) => props.onSortDir(d as SortDir)}
						ariaLabel="Sort direction"
						class="min-w-0 flex-1"
					/>
				</Show>
			</div>
			<div class="flex min-w-[18rem] flex-1 items-center gap-1.5">
				<Show when={cardScoped()}>
					<TextField class={cn("min-w-0 flex-1")}>
						<TextField.Input
							type="search"
							placeholder="Search"
							aria-label="Search"
							value={props.search}
							onInput={(e) => props.onSearch(e.currentTarget.value)}
							class={cn(searchInput, "w-full")}
						/>
					</TextField>
				</Show>
				<button
					type="button"
					onClick={props.onOpenIncoming}
					class="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-transparent bg-secondary px-3 text-sm text-foreground transition-opacity hover:opacity-90"
				>
					<Inbox class="size-4" />
					Incoming
					<span class="rounded-lg bg-primary px-1 text-xs font-medium text-primary-foreground">
						{props.incomingCount}
					</span>
				</button>
				<Show when={cardScoped()}>
					<FilterPopover
						allCards={props.allCards}
						filters={props.filters}
						onChange={props.onFilters}
					/>
				</Show>
				<ThemeToggle />
			</div>
		</div>
	);
}
