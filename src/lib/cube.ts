import type {
	CardLine,
	ColorCategory,
	SetInfo,
	SortDir,
	SortKey,
} from "../types";

/** Fixed section order — Moxfield's WUBRG + multicolor + colorless + lands (P1). */
export const COLOR_SECTIONS: { key: ColorCategory; label: string }[] = [
	{ key: "w", label: "White" },
	{ key: "u", label: "Blue" },
	{ key: "b", label: "Black" },
	{ key: "r", label: "Red" },
	{ key: "g", label: "Green" },
	{ key: "multicolor", label: "Multicolor" },
	{ key: "colorless", label: "Colorless" },
	{ key: "lands", label: "Lands" },
];

export const RARITY_ORDER = [
	"common",
	"uncommon",
	"rare",
	"mythic",
	"special",
	"bonus",
];

const KNOWN_TYPES = [
	"Creature",
	"Planeswalker",
	"Battle",
	"Instant",
	"Sorcery",
	"Artifact",
	"Enchantment",
	"Land",
];

/** Primary type parsed from the type line (spec § Grouping). */
export function primaryType(typeLine: string): string {
	const front = typeLine.split(" // ")[0] ?? "";
	const beforeDash = front.split(" — ")[0] ?? front;
	for (const word of beforeDash.split(" ")) {
		if (KNOWN_TYPES.includes(word)) return word;
	}
	return "Other";
}

/** Mana value buckets 0–6 plus "7+" (spec § Grouping). */
export function mvBucket(mv: number): string {
	return mv >= 7 ? "7+" : String(mv);
}

/** Scryfall CDN image, derived straight from the id (design § The page). */
export function scryfallImage(
	scryfallId: string,
	version: "small" | "normal" | "art_crop",
): string {
	return `https://cards.scryfall.io/${version}/front/${scryfallId[0]}/${scryfallId[1]}/${scryfallId}.jpg`;
}

/** The repo `image` override wins when present. */
export function displayImage(
	card: CardLine,
	version: "small" | "normal" | "art_crop",
): string {
	return card.image
		? `/${card.image}`
		: scryfallImage(card.scryfall_id, version);
}

export function setRelease(
	sets: Record<string, SetInfo>,
	code: string,
): string {
	return sets[code]?.released_at ?? "9999-12-31";
}

function rarityRank(rarity: string): number {
	const i = RARITY_ORDER.indexOf(rarity);
	return i === -1 ? RARITY_ORDER.length : i;
}

const COLOR_RANK = new Map(COLOR_SECTIONS.map((s, i) => [s.key, i]));

/**
 * Sorts within a section (or a flat list). Primary key per the toolbar,
 * direction applied to it only; mana-value ties break by name ascending (P1).
 * The datagrid's flat sorts reuse this with `setOrder` for set release order.
 */
export function sortCards(
	cards: CardLine[],
	sortBy: SortKey,
	dir: SortDir,
	sets: Record<string, SetInfo>,
): CardLine[] {
	const mult = dir === "asc" ? 1 : -1;
	const cmp = (a: CardLine, b: CardLine): number => {
		switch (sortBy) {
			case "mv": {
				const d = (a.mana_value - b.mana_value) * mult;
				if (d !== 0) return d;
				return a.name.localeCompare(b.name);
			}
			case "rarity": {
				const d = (rarityRank(a.rarity) - rarityRank(b.rarity)) * mult;
				if (d !== 0) return d;
				return a.name.localeCompare(b.name);
			}
			case "set": {
				const d =
					(
						setRelease(sets, a.set) + a.collector_number.padStart(6, "0")
					).localeCompare(
						setRelease(sets, b.set) + b.collector_number.padStart(6, "0"),
					) * mult;
				if (d !== 0) return d;
				return a.name.localeCompare(b.name);
			}
			case "color": {
				const d =
					((COLOR_RANK.get(a.color_category) ?? 99) -
						(COLOR_RANK.get(b.color_category) ?? 99)) *
					mult;
				if (d !== 0) return d;
				return a.name.localeCompare(b.name);
			}
			default:
				return a.name.localeCompare(b.name) * mult;
		}
	};
	return [...cards].sort(cmp);
}

export interface Section {
	key: string;
	label: string;
	cards: CardLine[];
}

/** Groups the (already filtered) cards per the toolbar's group-by. */
export function groupCards(
	cards: CardLine[],
	groupBy: "color" | "type" | "rarity" | "mv" | "set" | "none",
	sets: Record<string, SetInfo>,
): Section[] {
	if (groupBy === "none") return [{ key: "all", label: "All cards", cards }];
	const map = new Map<string, CardLine[]>();
	const keyOf = (c: CardLine): string => {
		switch (groupBy) {
			case "color":
				return c.color_category;
			case "type":
				return primaryType(c.type_line);
			case "rarity":
				return c.rarity;
			case "mv":
				return mvBucket(c.mana_value);
			case "set":
				return c.set;
		}
	};
	for (const c of cards) {
		const k = keyOf(c);
		const list = map.get(k);
		if (list) list.push(c);
		else map.set(k, [c]);
	}
	let sections: Section[];
	if (groupBy === "color") {
		sections = COLOR_SECTIONS.filter((s) => map.has(s.key)).map((s) => ({
			key: s.key,
			label: s.label,
			cards: map.get(s.key) ?? [],
		}));
	} else {
		const order =
			groupBy === "rarity"
				? RARITY_ORDER
				: groupBy === "mv"
					? ["0", "1", "2", "3", "4", "5", "6", "7+"]
					: null;
		const keys = [...map.keys()].sort((a, b) => {
			if (order) {
				const ia = order.indexOf(a);
				const ib = order.indexOf(b);
				return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
			}
			if (groupBy === "set") {
				return (
					setRelease(sets, a).localeCompare(setRelease(sets, b)) ||
					a.localeCompare(b)
				);
			}
			return a.localeCompare(b);
		});
		sections = keys.map((k) => ({
			key: k,
			label: groupBy === "set" ? (sets[k]?.name ?? k) : k,
			cards: map.get(k) ?? [],
		}));
	}
	return sections;
}

/** Substring search across name, owner, notes (spec § Search). */
export function matchesSearch(card: CardLine, q: string): boolean {
	if (q === "") return true;
	const needle = q.toLowerCase();
	return (
		card.name.toLowerCase().includes(needle) ||
		(card.owner ?? "").toLowerCase().includes(needle) ||
		(card.notes ?? "").toLowerCase().includes(needle)
	);
}
