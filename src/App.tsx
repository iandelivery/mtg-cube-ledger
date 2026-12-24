import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { DataGrid } from "./components/DataGrid";
import { DetailDrawer } from "./components/DetailPanel";
import { SectionBody, SectionHeader } from "./components/GridTile";
import { HistoryView } from "./components/HistoryView";
import { IncomingDrawer } from "./components/IncomingStrip";
import { PageHeader } from "./components/PageHeader";
import { Toolbar } from "./components/Toolbar";
import cubeJson from "./data/cube.json";
import historyJson from "./data/history.json";
import pendingJson from "./data/pending.json";
import setsJson from "./data/sets.json";
import { groupCards, matchesSearch, sortCards } from "./lib/cube";
import { createDebounced } from "./lib/utils";
import type {
	CardLine,
	Filters,
	GroupBy,
	HistoryData,
	SetInfo,
	SortDir,
	SortKey,
	ViewMode,
} from "./types";
import { EMPTY_FILTERS } from "./types";
import "./App.css";

const cards = cubeJson as CardLine[];
const pending = pendingJson as CardLine[];
const sets = setsJson as Record<string, SetInfo>;
const history = historyJson as HistoryData;

export default function App() {
	const [view, setView] = createSignal<ViewMode>("table");
	const [groupBy, setGroupBy] = createSignal<GroupBy>("color");
	const [sortBy, setSortBy] = createSignal<SortKey>("name");
	const [sortDir, setSortDir] = createSignal<SortDir>("asc");
	const [search, setSearch] = createSignal("");
	const debouncedSearch = createDebounced(search, 150);
	const [filters, setFilters] = createSignal<Filters>({ ...EMPTY_FILTERS });
	const [selected, setSelected] = createSignal<CardLine | null>(null);
	const [incomingOpen, setIncomingOpen] = createSignal(false);

	const filtered = createMemo(() =>
		cards.filter((c) => {
			const f = filters();
			if (!matchesSearch(c, debouncedSearch())) return false;
			if (f.colors.length > 0 && !f.colors.includes(c.color_category))
				return false;
			if (f.owners.length > 0 && !f.owners.includes(c.owner ?? ""))
				return false;
			if (f.status !== "all") {
				if (
					f.status === "proxy" &&
					(c.status !== "proxy" || c.proxy_style !== "faithful")
				)
					return false;
				if (
					f.status === "proxy-custom" &&
					(c.status !== "proxy" || c.proxy_style !== "custom")
				)
					return false;
				if (f.status === "authentic" && c.status !== "authentic") return false;
			}
			if (f.languages.length > 0 && !f.languages.includes(c.language))
				return false;
			if (f.uncertainOnly && c.uncertain !== true) return false;
			return true;
		}),
	);

	const sections = createMemo(() =>
		groupCards(filtered(), groupBy(), sets).map((s) => ({
			...s,
			cards: sortCards(s.cards, sortBy(), sortDir(), sets),
		})),
	);

	return (
		<div class="flex h-dvh flex-col bg-background text-foreground">
			<Toolbar
				view={view()}
				onView={setView}
				groupBy={groupBy()}
				onGroupBy={setGroupBy}
				sortBy={sortBy()}
				onSortBy={setSortBy}
				sortDir={sortDir()}
				onSortDir={setSortDir}
				search={search()}
				onSearch={setSearch}
				filters={filters()}
				onFilters={setFilters}
				allCards={cards}
				incomingCount={pending.length}
				onOpenIncoming={() => setIncomingOpen(true)}
			/>
			<main class="flex min-h-0 flex-1 flex-col gap-4 px-4 py-4">
				<Switch>
					<Match when={view() === "table"}>
						<DataGrid
							cards={filtered()}
							sets={sets}
							onSelect={setSelected}
							header={<PageHeader count={cards.length} />}
						/>
					</Match>
					<Match when={view() === "grid"}>
						<div class="min-h-0 flex-1 overflow-y-auto" data-scroll-root>
							<PageHeader count={cards.length} />
							<For each={sections()}>
								{(s) => (
									<section aria-label={s.label} class="cv-section">
										<SectionHeader label={s.label} count={s.cards.length}>
											<SectionBody cards={s.cards} onSelect={setSelected} />
										</SectionHeader>
									</section>
								)}
							</For>
						</div>
					</Match>
					<Match when={view() === "history"}>
						<HistoryView
							entries={history.entries}
							cards={cards}
							pending={pending}
							onSelect={setSelected}
						/>
					</Match>
				</Switch>
			</main>
			<Show when={selected()}>
				{(card) => (
					<DetailDrawer
						card={card()}
						sets={sets}
						onClose={() => setSelected(null)}
					/>
				)}
			</Show>
			<IncomingDrawer
				cards={pending}
				open={incomingOpen()}
				onClose={() => setIncomingOpen(false)}
			/>
		</div>
	);
}
