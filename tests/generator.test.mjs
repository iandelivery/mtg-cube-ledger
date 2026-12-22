import { describe, expect, it } from "vitest";
import { generate } from "../scripts/generate.mjs";

const line = (over = {}) => ({
	name: "Lightning Bolt",
	scryfall_id: "id-bolt",
	set: "m10",
	collector_number: "146",
	status: "authentic",
	language: "en",
	owner: "ian",
	color_category: "r",
	mana_value: 1,
	mana_cost: "{R}",
	rarity: "common",
	type_line: "Instant",
	...over,
});

const sets = {
	m10: {
		name: "Magic 2010",
		icon_svg_uri: "https://example.com/m10.svg",
		released_at: "2009-10-02",
	},
};

const valid = (cubeOver, pendingOver) =>
	generate({
		cubeLines: [line(cubeOver)],
		pendingLines: [
			line({
				name: "Oko, Thief of Crowns",
				scryfall_id: "id-oko",
				set: "eld",
				color_category: "multicolor",
				mana_value: 4,
				mana_cost: "{1}{B}{R}",
				rarity: "mythic",
				type_line: "Card",
				...pendingOver,
			}),
		],
		setsCache: {
			...sets,
			eld: {
				name: "Throne of Eldraine",
				icon_svg_uri: "https://example.com/eld.svg",
				released_at: "2019-10-04",
			},
		},
	});

describe("generator contract", () => {
	it("conforms and orders cube before pending by (color_category, name)", () => {
		const out = generate({
			cubeLines: [
				line({ name: "Zital", color_category: "r" }),
				line({ name: "Anje", scryfall_id: "id-anje" }),
				line({
					name: "Sol Ring",
					scryfall_id: "id-sol",
					color_category: "colorless",
					mana_value: 1,
					rarity: "rare",
					type_line: "Artifact",
					status: "proxy",
					proxy_style: "faithful",
				}),
			],
			pendingLines: [line({ name: "A待", scryfall_id: "id-wait" })],
			setsCache: sets,
		});
		expect(out.cube.map((l) => l.name)).toEqual(["Anje", "Zital", "Sol Ring"]); // r before colorless
		expect(out.pending.map((l) => l.name)).toEqual(["A待"]);
	});

	it("is deterministic — same input, same output", () => {
		expect(JSON.stringify(valid())).toEqual(JSON.stringify(valid()));
	});

	it("emits only schema keys, sorted", () => {
		const [l] = valid({ notes: "hello", image: "images/x.jpg" }).cube;
		expect(Object.keys(l)).toEqual([
			"name",
			"scryfall_id",
			"set",
			"collector_number",
			"status",
			"image",
			"language",
			"owner",
			"color_category",
			"mana_value",
			"mana_cost",
			"rarity",
			"type_line",
			"notes",
		]);
	});

	it("rejects duplicate scryfall_id within a file", () => {
		expect(() =>
			generate({
				cubeLines: [line(), line()],
				pendingLines: [],
				setsCache: sets,
			}),
		).toThrow(/duplicate/);
	});

	it("rejects proxy_style on authentic lines", () => {
		expect(() => valid({ proxy_style: "custom" })).toThrow(/forbidden/);
	});

	it("rejects unknown color_category", () => {
		expect(() => valid({ color_category: "gold" })).toThrow(
			/bad color_category/,
		);
	});

	it("rejects a ledger set missing from the cache", () => {
		expect(() =>
			generate({ cubeLines: [line()], pendingLines: [], setsCache: {} }),
		).toThrow(/update-sets/);
	});

	it("slices the set cache to used codes", () => {
		const out = valid();
		expect(Object.keys(out.sets)).toEqual(["eld", "m10"]);
	});
});
