import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MANA_SYMBOL_SVG } from "../src/lib/mana-symbols.generated";

const dataSymbols = () => {
	const tokens = new Set<string>();
	for (const file of ["src/data/cube.json", "src/data/pending.json"]) {
		const cards: { mana_cost: string }[] = JSON.parse(
			readFileSync(file, "utf8"),
		);
		for (const card of cards) {
			for (const m of String(card.mana_cost ?? "").matchAll(/\{([^}]+)\}/g)) {
				tokens.add(m[1].toLowerCase());
			}
		}
	}
	return tokens;
};

describe("mana symbol registry", () => {
	it("covers every mana symbol used by the cube and pending data", () => {
		const missing = [...dataSymbols()].filter((s) => !(s in MANA_SYMBOL_SVG));
		expect(missing).toEqual([]);
	});
});
