import { createMemo, createSignal, For, Show } from "solid-js";
import { DataGrid } from "./components/DataGrid";
import { DetailDrawer } from "./components/DetailPanel";
import { SectionBody, SectionHeader } from "./components/GridTile";
import { IncomingDrawer } from "./components/IncomingStrip";
import { Toolbar } from "./components/Toolbar";
import cubeJson from "./data/cube.json";
import metaJson from "./data/meta.json";
import pendingJson from "./data/pending.json";
import setsJson from "./data/sets.json";
import { groupCards, matchesSearch, sortCards } from "./lib/cube";
import type {
	CardLine,
	Filters,
	GroupBy,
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
const title = (metaJson as { title: string }).title;

export default function App() {
	const [view, setView] = createSignal<ViewMode>("grid");
	const [groupBy, setGroupBy] = createSignal<GroupBy>("color");
	const [sortBy, setSortBy] = createSignal<SortKey>("name");
	const [sortDir, setSortDir] = createSignal<SortDir>("asc");
	const [search, setSearch] = createSignal("");
	const [filters, setFilters] = createSignal<Filters>({ ...EMPTY_FILTERS });
	const [selected, setSelected] = createSignal<CardLine | null>(null);
	const [incomingOpen, setIncomingOpen] = createSignal(false);

	const filtered = createMemo(() =>
		cards.filter((c) => {
			const f = filters();
			if (!matchesSearch(c, search())) return false;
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
				<Show
					when={view() !== "table"}
					fallback={
						<>
							<header class="mb-4 flex items-baseline gap-2">
								<h1 class="text-4xl font-bold tracking-tight">{title}</h1>
								<span class="text-sm font-normal text-muted-foreground">
									{cards.length} {cards.length === 1 ? "card" : "cards"}
								</span>
							</header>
							<DataGrid cards={filtered()} sets={sets} onSelect={setSelected} />
						</>
					}
				>
					<div class="min-h-0 flex-1 overflow-y-auto">
						<header class="mb-4 flex items-baseline gap-2">
							<h1 class="text-4xl font-bold tracking-tight">{title}</h1>
							<span class="text-sm font-normal text-muted-foreground">
								{cards.length} {cards.length === 1 ? "card" : "cards"}
							</span>
						</header>
						<For each={sections()}>
							{(s) => (
								<section aria-label={s.label}>
									<SectionHeader label={s.label} count={s.cards.length}>
										<SectionBody cards={s.cards} onSelect={setSelected} />
									</SectionHeader>
								</section>
							)}
						</For>
					</div>
				</Show>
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
