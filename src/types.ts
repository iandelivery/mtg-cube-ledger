export type ColorCategory =
	"w" | "u" | "b" | "r" | "g" | "multicolor" | "colorless" | "lands";

export type CardStatus = "proxy" | "authentic";
export type ProxyStyle = "faithful" | "custom";

/** One line of cube.jsonl / pending.jsonl (see docs/design-system/DESIGN.md § Data model). */
export interface CardLine {
	name: string;
	scryfall_id: string;
	set: string;
	collector_number: string;
	status: CardStatus;
	proxy_style?: ProxyStyle;
	/** Foil finish — present only on foil lines; absent means nonFoil. */
	foil?: true;
	/** Optional repo image override; wins over Scryfall art when present. */
	image?: string;
	language: string;
	owner?: string;
	uncertain?: true;
	color_category: ColorCategory;
	mana_value: number;
	/** Scryfall mana cost string, e.g. "{1}{B}" — drives pip display. */
	mana_cost: string;
	rarity: string;
	type_line: string;
	notes?: string;
}

export interface SetInfo {
	name: string;
	icon_svg_uri: string;
	released_at: string;
}

export type ViewMode = "grid" | "table" | "history";
export type GroupBy = "color" | "type" | "rarity" | "mv" | "set" | "none";
export type SortKey = "name" | "mv" | "rarity" | "set" | "color";
export type SortDir = "asc" | "desc";

export type StatusFilter = "all" | "proxy" | "proxy-custom" | "authentic";

export interface Filters {
	colors: ColorCategory[];
	owners: string[];
	status: StatusFilter;
	languages: string[];
	uncertainOnly: boolean;
}

export const EMPTY_FILTERS: Filters = {
	colors: [],
	owners: [],
	status: "all",
	languages: [],
	uncertainOnly: false,
};

/** One card named by a history entry (subject bracket or `Card:` line). */
export interface HistoryCard {
	name: string;
	set: string;
	collectorNumber: string;
}

/**
 * One ledger change (docs/workflow.md § History page). Emitted by
 * scripts/generate.mjs's history step into src/data/history.json; `cards`
 * is null on legacy-era entries, which are summarized from the commit
 * subject and diff, not parsed.
 */
export interface HistoryEntry {
	sha: string;
	/** Commit author date, ISO 8601 with offset. */
	date: string;
	action: string;
	cards: HistoryCard[] | null;
	owner?: string;
	reason?: string;
	summary: string;
	subject: string;
}

export interface HistoryData {
	generatedAt: string;
	entries: HistoryEntry[];
}
