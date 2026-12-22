import type { JSX } from "@solidjs/web";
import {
	type Column,
	type ColumnDef,
	columnFilteringFeature,
	createFilteredRowModel,
	createSortedRowModel,
	createTable,
	filterFn_equals,
	filterFn_includesString,
	filterFn_inNumberRange,
	type Row,
	rowSortingFeature,
	tableFeatures,
} from "@tanstack/solid-table";
import { createVirtualizer } from "@tanstack/solid-virtual";
import { createSignal, For, Show, untrack } from "solid-js";
import { primaryType, RARITY_ORDER, setRelease } from "../lib/cube";
import { cn } from "../lib/utils";
import type { CardLine, SetInfo } from "../types";
import { SortCaret } from "./Icons";
import { ManaPips } from "./ManaPips";

/**
 * TanStack Table v9 feature set: column-header sorting + per-column filters,
 * with cached filtered/sorted row models. Filter/sort functions are passed
 * per column, so no function registries are needed.
 */
const datagridFeatures = tableFeatures({
	columnFilteringFeature,
	rowSortingFeature,
	filteredRowModel: createFilteredRowModel(),
	sortedRowModel: createSortedRowModel(),
	columnMeta: {} as { label: string; kind: "text" | "enum" | "range" },
});

type Features = typeof datagridFeatures;
type DRow = Row<Features, CardLine>;
type DColumn = Column<Features, CardLine, unknown>;
type DColumnDef = ColumnDef<Features, CardLine, unknown>;

type ColKey =
	| "name"
	| "set"
	| "collector_number"
	| "mana_value"
	| "rarity"
	| "type"
	| "language"
	| "owner"
	| "status"
	| "notes";

const detailTrigger =
	"cursor-pointer text-left transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2";

/** Shared column template for header and body rows so they stay aligned. */
const GRID_COLS =
	"[grid-template-columns:minmax(10rem,2.2fr)_minmax(5.5rem,0.8fr)_minmax(2.75rem,0.45fr)_minmax(6rem,0.6fr)_minmax(5rem,0.6fr)_minmax(7rem,0.9fr)_minmax(3.25rem,0.4fr)_minmax(5rem,0.6fr)_minmax(6rem,0.65fr)_minmax(8rem,1.3fr)]";

const ROW_H = 33;

const cellValue = (c: CardLine, key: ColKey): string => {
	switch (key) {
		case "type":
			return primaryType(c.type_line);
		case "notes":
			return c.notes ?? "";
		case "owner":
			return c.owner ?? "";
		default:
			return String(c[key]);
	}
};

const cellText = (
	c: CardLine,
	key: ColKey,
	sets: Record<string, SetInfo>,
): JSX.Element => {
	switch (key) {
		case "set":
			return (
				<span class="inline-flex items-center gap-1 whitespace-nowrap">
					<Show when={sets[c.set]?.icon_svg_uri}>
						{(uri) => (
							<img src={uri()} alt="" loading="lazy" class="size-4 set-icon" />
						)}
					</Show>
					<span class="uppercase">{c.set}</span>
				</span>
			);
		case "rarity":
		case "status":
			return <span class="capitalize">{cellValue(c, key)}</span>;
		case "language":
			return <span class="uppercase">{c.language}</span>;
		case "mana_value":
			return <ManaPips cost={c.mana_cost} />;
		case "name":
			return <span class="whitespace-nowrap font-medium">{c.name}</span>;
		default:
			return <span class="whitespace-nowrap">{cellValue(c, key)}</span>;
	}
};

/** Ascending comparator over a picked value, name as the tie-break. */
const makeSort =
	(pick: (c: CardLine) => string | number, numeric = false) =>
	(a: DRow, b: DRow): number => {
		const va = pick(a.original);
		const vb = pick(b.original);
		const d = numeric
			? (va as number) - (vb as number)
			: String(va).localeCompare(String(vb));
		return d !== 0 ? d : a.original.name.localeCompare(b.original.name);
	};

const buildColumns = (props: {
	sets: Record<string, SetInfo>;
	onSelect: (c: CardLine) => void;
}): DColumnDef[] => {
	return [
		{
			id: "name",
			header: "Name",
			meta: { label: "Name", kind: "text" },
			accessorFn: (c) => c.name,
			sortFn: makeSort((c) => c.name),
			filterFn: filterFn_includesString,
		},
		{
			id: "set",
			header: "Set",
			meta: { label: "Set", kind: "enum" },
			accessorFn: (c) => c.set,
			sortFn: makeSort(
				(c) =>
					setRelease(props.sets, c.set) + c.collector_number.padStart(6, "0"),
			),
			filterFn: filterFn_equals,
		},
		{
			id: "collector_number",
			header: "#",
			meta: { label: "#", kind: "text" },
			accessorFn: (c) => c.collector_number,
			sortFn: makeSort((c) => c.collector_number),
			filterFn: filterFn_includesString,
		},
		{
			id: "mana_value",
			header: "MV",
			meta: { label: "MV", kind: "range" },
			accessorFn: (c) => c.mana_value,
			sortFn: makeSort((c) => c.mana_value, true),
			filterFn: filterFn_inNumberRange,
		},
		{
			id: "rarity",
			header: "Rarity",
			meta: { label: "Rarity", kind: "enum" },
			accessorFn: (c) => c.rarity,
			sortFn: makeSort((c) => RARITY_ORDER.indexOf(c.rarity), true),
			filterFn: filterFn_equals,
		},
		{
			id: "type",
			header: "Type",
			meta: { label: "Type", kind: "enum" },
			accessorFn: (c) => primaryType(c.type_line),
			sortFn: makeSort((c) => primaryType(c.type_line)),
			filterFn: filterFn_equals,
		},
		{
			id: "language",
			header: "Lang",
			meta: { label: "Lang", kind: "enum" },
			accessorFn: (c) => c.language,
			sortFn: makeSort((c) => c.language),
			filterFn: filterFn_equals,
		},
		{
			id: "owner",
			header: "Owner",
			meta: { label: "Owner", kind: "enum" },
			accessorFn: (c) => c.owner ?? "",
			sortFn: makeSort((c) => c.owner ?? ""),
			filterFn: filterFn_equals,
		},
		{
			id: "status",
			header: "Status",
			meta: { label: "Status", kind: "enum" },
			accessorFn: (c) => c.status,
			sortFn: makeSort((c) => c.status),
			filterFn: filterFn_equals,
		},
		{
			id: "notes",
			header: "Notes",
			meta: { label: "Notes", kind: "text" },
			accessorFn: (c) => c.notes ?? "",
			sortFn: makeSort((c) => c.notes ?? ""),
			filterFn: filterFn_includesString,
		},
	];
};

const enumOptions = (key: ColKey, cards: CardLine[]): string[] => {
	const vals = [
		...new Set(cards.map((c) => cellValue(c, key)).filter((v) => v !== "")),
	].sort();
	if (key === "rarity") {
		return RARITY_ORDER.filter((r) => vals.includes(r));
	}
	if (key === "status") {
		return ["authentic", "proxy"];
	}
	return vals;
};

const keyLabel = (
	value: string,
	key: ColKey,
	sets: Record<string, SetInfo>,
): string => {
	if (key === "set") {
		const s = sets[value];
		return s ? `${value} — ${s.name}` : value;
	}
	if (key === "status" || key === "rarity") {
		return value.charAt(0).toUpperCase() + value.slice(1);
	}
	return value;
};

/**
 * The datagrid (spec § Table), built on TanStack Table + TanStack Virtual:
 * one flat virtualized row set, column-header sort with direction toggle,
 * per-column filters ANDed with the toolbar's. The toolbar's group-by and
 * sort-by have no effect here.
 */
export function DataGrid(props: {
	cards: CardLine[];
	sets: Record<string, SetInfo>;
	onSelect: (card: CardLine) => void;
}) {
	const columns = buildColumns(props);
	const table = createTable({
		get data() {
			return props.cards;
		},
		features: datagridFeatures,
		columns,
		initialState: { sorting: [{ id: "name", desc: false }] },
		enableSortingRemoval: false,
		sortDescFirst: false,
	});
	const leafColumns = table.getAllLeafColumns();
	const rows = () => table.getRowModel().rows;

	let scrollEl: HTMLDivElement | undefined;
	const [headerEl, setHeaderEl] = createSignal<HTMLDivElement | null>(null);
	const virtualizer = createVirtualizer({
		get count() {
			return rows().length;
		},
		getScrollElement: () => scrollEl ?? null,
		estimateSize: () => ROW_H,
		overscan: 10,
		get scrollMargin() {
			return headerEl()?.offsetHeight ?? 0;
		},
	});

	const activeFilterCount = () => table.atoms.columnFilters.get().length;
	const metaOf = (column: DColumn) =>
		column.columnDef.meta ?? { label: column.id, kind: "text" as const };

	const filterControl = (column: DColumn): JSX.Element => {
		const { kind, label } = metaOf(column);
		if (kind === "text") {
			return (
				<input
					type="search"
					placeholder="contains"
					aria-label={`Filter ${label}`}
					value={(column.getFilterValue() as string | undefined) ?? ""}
					onInput={(e) => column.setFilterValue(e.currentTarget.value)}
					class="w-full min-w-0 rounded-lg border border-input bg-background px-1 py-0.5 text-xs text-primary placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1"
				/>
			);
		}
		if (kind === "enum") {
			return (
				<select
					aria-label={`Filter ${label}`}
					value={(column.getFilterValue() as string | undefined) ?? ""}
					onChange={(e) =>
						column.setFilterValue(e.currentTarget.value || undefined)
					}
					class="w-full min-w-0 rounded-lg border border-input bg-background px-1 py-0.5 text-xs text-primary focus-visible:outline-2 focus-visible:outline-offset-1"
				>
					<option value="">All</option>
					<For each={enumOptions(column.id as ColKey, props.cards)}>
						{(v) => (
							<option value={v}>
								{keyLabel(v, column.id as ColKey, props.sets)}
							</option>
						)}
					</For>
				</select>
			);
		}
		const range = () =>
			(column.getFilterValue() as [number | undefined, number | undefined]) ??
			[];
		const rangeText = (v: number | undefined) => (v ?? "") as string;
		const setRangePart = (part: 0 | 1, raw: string) => {
			const num = raw === "" ? undefined : Number(raw);
			column.setFilterValue((old: unknown) => {
				const prev = (old ?? []) as [number | undefined, number | undefined];
				const next: [number | undefined, number | undefined] = [
					prev[0],
					prev[1],
				];
				next[part] = num;
				return next[0] === undefined && next[1] === undefined
					? undefined
					: next;
			});
		};
		return (
			<span class="flex items-center gap-0.5">
				<input
					type="number"
					placeholder="min"
					aria-label="Minimum mana value"
					value={rangeText(range()[0])}
					onInput={(e) => setRangePart(0, e.currentTarget.value)}
					class="w-full min-w-0 rounded-lg border border-input bg-background px-1 py-0.5 text-xs text-primary placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1"
				/>
				<span class="text-muted-foreground">–</span>
				<input
					type="number"
					placeholder="max"
					aria-label="Maximum mana value"
					value={rangeText(range()[1])}
					onInput={(e) => setRangePart(1, e.currentTarget.value)}
					class="w-full min-w-0 rounded-lg border border-input bg-background px-1 py-0.5 text-xs text-primary placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1"
				/>
			</span>
		);
	};

	const cellContent = (column: DColumn, card: CardLine): JSX.Element => {
		const key = column.id as ColKey;
		return (
			<Show when={key === "name"} fallback={cellText(card, key, props.sets)}>
				<button
					type="button"
					class={cn(detailTrigger, "block max-w-56 truncate")}
					aria-label={`Details: ${card.name}`}
					onClick={() => props.onSelect(card)}
				>
					{cellText(card, key, props.sets)}
				</button>
			</Show>
		);
	};

	return (
		<div class="flex min-h-0 flex-1 flex-col">
			<Show when={activeFilterCount() > 0}>
				<button
					type="button"
					onClick={() => table.resetColumnFilters()}
					class="mb-1 self-start rounded-lg border border-border px-2 py-0.5 text-xs text-muted-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
				>
					Clear {activeFilterCount()} column filter
					{activeFilterCount() === 1 ? "" : "s"}
				</button>
			</Show>
			<div
				ref={scrollEl}
				class="min-h-0 flex-1 overflow-auto rounded-lg border border-border"
			>
				<Show
					when={rows().length > 0}
					fallback={
						<div class="p-4 text-center text-muted-foreground">
							No cards match.
						</div>
					}
				>
					<table class="min-w-full text-left text-sm">
						<thead>
							<tr
								ref={setHeaderEl}
								class={cn(
									"sticky top-0 z-20 grid items-start bg-secondary",
									GRID_COLS,
								)}
							>
								<For each={leafColumns}>
									{(column) => (
										<th
											scope="col"
											class="border-b border-border p-1 font-normal"
										>
											<button
												type="button"
												onClick={() => column.toggleSorting()}
												aria-label={`Sort by ${metaOf(column).label}`}
												class={cn(
													"flex w-full items-center gap-1 rounded-lg px-1 py-0.5 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2",
													column.getIsSorted() !== false
														? "font-medium text-foreground"
														: "text-muted-foreground",
												)}
											>
												{metaOf(column).label}
												<Show when={column.getIsSorted() !== false}>
													<SortCaret
														descending={column.getIsSorted() === "desc"}
														class="size-3"
													/>
												</Show>
											</button>
											{filterControl(column)}
										</th>
									)}
								</For>
							</tr>
						</thead>
						<tbody
							class="relative grid"
							style={{ height: `${virtualizer.getTotalSize()}px` }}
						>
							<For each={virtualizer.getVirtualItems()}>
								{(virtualRow) => {
									const row = rows()[virtualRow.index];
									return (
										<Show when={row}>
											{(r) => (
												<tr
													class={cn(
														"absolute inset-x-0 top-0 grid items-center overflow-hidden border-b border-border transition-colors hover:bg-card",
														GRID_COLS,
													)}
													style={{
														height: `${virtualRow.size}px`,
														transform: `translateY(${virtualRow.start - untrack(() => virtualizer.options.scrollMargin)}px)`,
													}}
												>
													<For each={leafColumns}>
														{(column) => (
															<td class="min-w-0 p-1">
																{cellContent(column, r().original)}
															</td>
														)}
													</For>
												</tr>
											)}
										</Show>
									);
								}}
							</For>
						</tbody>
					</table>
				</Show>
			</div>
			<p class="mt-1 text-xs text-muted-foreground">
				{rows().length} of {props.cards.length} cards
			</p>
		</div>
	);
}
