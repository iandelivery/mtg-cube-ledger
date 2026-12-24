import { createMemo, createSignal, For, Show } from "solid-js";
import { cn } from "../lib/utils";
import type { CardLine, HistoryCard, HistoryEntry } from "../types";
import { FilterSelect, FilterTextInput } from "./FilterControls";

const detailTrigger =
	"cursor-pointer text-left transition-opacity hover:opacity-90";

/** Same chip anatomy as Badge.tsx, tinted per action group. */
const chip =
	"inline-flex items-center rounded-md border border-border px-1.5 py-0.5 text-[0.6875rem] leading-none font-medium";

const groupHeading =
	"sticky top-0 z-10 bg-background py-1 text-xs font-medium uppercase tracking-wide text-muted-foreground";

/** add-family changes read positive, removals destructive, the rest neutral;
 * legacy entries stay muted (workflow.md § History page, operator kickoff). */
const ACTION_GROUP: Record<string, string> = {
	add: "positive",
	"pending-add": "positive",
	import: "positive",
	remove: "destructive",
	"pending-reject": "destructive",
	edit: "neutral",
	"pending-edit": "neutral",
	"pending-verify": "neutral",
	"pending-install": "neutral",
	"update-sets": "neutral",
	audit: "neutral",
	legacy: "muted",
};

const GROUP_CLASS: Record<string, string> = {
	positive: "border-transparent bg-primary/15 text-primary",
	destructive: "border-transparent bg-destructive/15 text-destructive",
	neutral: "border-transparent bg-secondary text-foreground",
	muted: "bg-background text-muted-foreground",
};

/** Bulk entries expand per `Card:` line; names cap so an import can't flood the list. */
const MAX_NAMES = 8;

/**
 * The change record (spec § History page): reverse-chron rows grouped by
 * day, each with the time, an action badge, card name(s) that open the
 * detail drawer, and the reason/summary text — filtered by action, owner,
 * and free text inside the view.
 */
export function HistoryView(props: {
	entries: HistoryEntry[];
	cards: CardLine[];
	pending: CardLine[];
	onSelect: (card: CardLine) => void;
}) {
	const [action, setAction] = createSignal("");
	const [owner, setOwner] = createSignal("");
	const [search, setSearch] = createSignal("");

	const actions = () =>
		[...new Set(props.entries.map((e) => e.action).filter(Boolean))].sort();
	const owners = () =>
		[
			...new Set(
				props.entries
					.map((e) => e.owner)
					.filter((o): o is string => o !== undefined),
			),
		].sort();

	const filtered = createMemo(() => {
		const needle = search().trim().toLowerCase();
		return props.entries.filter((e) => {
			if (action() !== "" && e.action !== action()) return false;
			if (owner() !== "" && e.owner !== owner()) return false;
			if (needle !== "") {
				const hay = [
					e.summary,
					e.subject,
					e.reason ?? "",
					...(e.cards ?? []).map((c) => c.name),
				]
					.join(" ")
					.toLowerCase();
				if (!hay.includes(needle)) return false;
			}
			return true;
		});
	});

	// Entries arrive newest-first, so contiguous day runs are the full grouping.
	const groups = createMemo(() => {
		const out: { day: string; entries: HistoryEntry[] }[] = [];
		for (const e of filtered()) {
			const day = e.date.slice(0, 10);
			const last = out.at(-1);
			if (last && last.day === day) last.entries.push(e);
			else out.push({ day, entries: [e] });
		}
		return out;
	});

	/** The current card a history row names, resolved by name + printing. */
	const resolve = (c: HistoryCard): CardLine | undefined => {
		const match = (list: CardLine[]) =>
			list.find(
				(x) =>
					x.name === c.name &&
					x.set === c.set &&
					x.collector_number === c.collectorNumber,
			);
		return match(props.cards) ?? match(props.pending);
	};

	const cardName = (c: HistoryCard) => {
		const card = resolve(c);
		return (
			<Show when={card} fallback={<span class="font-medium">{c.name}</span>}>
				{(resolved) => (
					<button
						type="button"
						class={cn(detailTrigger, "font-medium")}
						aria-label={`Details: ${c.name}`}
						onClick={() => props.onSelect(resolved())}
					>
						{c.name}
					</button>
				)}
			</Show>
		);
	};

	return (
		<div class="flex min-h-0 flex-1 flex-col">
			{/* py-1 gives the 4px focus ring (2px outline + 2px offset) room to
				render without overlapping the day headings below. */}
			<div class="flex flex-wrap items-center gap-2 py-1">
				<div class="flex items-center gap-1.5">
					<span class="text-xs text-muted-foreground" aria-hidden="true">
						Action
					</span>
					<div class="w-28">
						<FilterSelect
							label="Filter by action"
							value={action()}
							onChange={setAction}
							options={actions().map((a) => ({ value: a, label: a }))}
						/>
					</div>
				</div>
				<div class="flex items-center gap-1.5">
					<span class="text-xs text-muted-foreground" aria-hidden="true">
						Owner
					</span>
					<div class="w-32">
						<FilterSelect
							label="Filter by owner"
							value={owner()}
							onChange={setOwner}
							options={owners().map((o) => ({ value: o, label: o }))}
						/>
					</div>
				</div>
				<div class="min-w-[12rem] flex-1">
					<FilterTextInput
						label="Search history"
						value={search()}
						onInput={setSearch}
					/>
				</div>
				<p class="text-xs text-muted-foreground">
					{filtered().length} of {props.entries.length} entries
				</p>
			</div>
			<Show
				when={filtered().length > 0}
				fallback={
					<p class="py-16 text-center text-sm text-muted-foreground">
						No changes recorded.
					</p>
				}
			>
				<div
					class="min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto"
					data-scroll-root
				>
					<For each={groups()}>
						{(g) => (
							<section aria-label={g.day}>
								<p class={groupHeading}>{g.day}</p>
								<ul class="mb-2 flex flex-col divide-y divide-border/60">
									<For each={g.entries}>
										{(e) => (
											<li class="flex items-start justify-between gap-2 py-1.5 text-sm">
												<div class="min-w-0">
													<div class="flex flex-wrap items-center gap-1.5">
														<span class="text-xs tabular-nums text-muted-foreground">
															{e.date.slice(11, 16)}
														</span>
														<span
															class={cn(
																chip,
																GROUP_CLASS[
																	ACTION_GROUP[e.action] ?? "neutral"
																],
															)}
														>
															{e.action}
														</span>
														<Show when={e.cards !== null}>
															<For each={(e.cards ?? []).slice(0, MAX_NAMES)}>
																{(c) => (
																	<span class="flex items-center gap-1">
																		{cardName(c)}
																		<span class="text-xs tabular-nums text-muted-foreground">
																			[{c.set} #{c.collectorNumber}]
																		</span>
																	</span>
																)}
															</For>
															<Show when={(e.cards?.length ?? 0) > MAX_NAMES}>
																<span class="text-xs text-muted-foreground">
																	+{(e.cards?.length ?? 0) - MAX_NAMES} more
																</span>
															</Show>
														</Show>
													</div>
													{/* Legacy rows render the commit subject — they are
														summarized, not parsed. */}
													<Show when={e.action === "legacy"}>
														<p class="mt-0.5 text-xs">{e.subject}</p>
													</Show>
													<Show when={e.reason ?? e.summary}>
														{(text) => (
															<p class="mt-0.5 text-xs text-muted-foreground">
																{text()}
															</p>
														)}
													</Show>
												</div>
												<Show when={e.owner}>
													<span class="shrink-0 text-xs text-muted-foreground">
														{e.owner}
													</span>
												</Show>
											</li>
										)}
									</For>
								</ul>
							</section>
						)}
					</For>
				</div>
			</Show>
		</div>
	);
}
