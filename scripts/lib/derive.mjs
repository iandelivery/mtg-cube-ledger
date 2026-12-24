// Derived-field computation from a Scryfall card object — the definition
// G2 re-derivation checks stored values against. Pure functions, no I/O.
//
// Rules (DESIGN.md § Data model):
//   - color_category comes from colors + type_line; lands win whenever the
//     type line says Land (e.g. "Instant // Land" MDFCs file as lands); a
//     multi-faced card takes its front face's colors (Scryfall omits
//     top-level colors when the faces differ); empty colors is colorless,
//     two or more is multicolor.
//   - mana_cost is "" on costless cards; on multi-faced cards the non-empty
//     face costs join with " // ".
//   - mana_value is Scryfall's cmc verbatim.
export function colorCategory(card) {
	if ((card.type_line ?? "").includes("Land")) return "lands";
	const colors = card.colors ?? card.card_faces?.[0]?.colors ?? [];
	if (colors.length === 0) return "colorless";
	if (colors.length >= 2) return "multicolor";
	return colors[0].toLowerCase();
}

export function manaValue(card) {
	return card.cmc;
}

export function manaCost(card) {
	if (card.card_faces)
		return card.card_faces
			.map((f) => f.mana_cost)
			.filter(Boolean)
			.join(" // ");
	return card.mana_cost ?? "";
}

export function rarity(card) {
	return card.rarity;
}

export function typeLine(card) {
	return card.type_line;
}

/** Whether the printing exists in foil (finishes includes foil). */
export function canBeFoil(card) {
	return card.finishes?.includes("foil") ?? false;
}
