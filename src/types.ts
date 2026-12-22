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

export type ViewMode = "grid" | "table";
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
