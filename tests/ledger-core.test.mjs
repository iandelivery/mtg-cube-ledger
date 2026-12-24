import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generate } from "../scripts/generate.mjs";
import {
	canBeFoil,
	colorCategory,
	manaCost,
	manaValue,
	rarity,
	typeLine,
} from "../scripts/lib/derive.mjs";
import {
	parseJsonl,
	serializeLedger,
	validateLedger,
	validateLine,
} from "../scripts/lib/schema.mjs";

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

const pendingLine = (over = {}) =>
	line({
		name: "Oko, Thief of Crowns",
		scryfall_id: "id-oko",
		set: "eld",
		color_category: "multicolor",
		mana_value: 4,
		mana_cost: "{1}{B}{R}",
		rarity: "mythic",
		type_line: "Card",
		uncertain: true,
		...over,
	});

const sets = {
	m10: { name: "Magic 2010", icon_svg_uri: "https://example.com/m10.svg" },
	eld: {
		name: "Throne of Eldraine",
		icon_svg_uri: "https://example.com/eld.svg",
	},
	leb: {
		name: "Unlimited Edition",
		icon_svg_uri: "https://example.com/leb.svg",
	},
};

const gatesOf = (violations) => violations.map((v) => v.gate);

describe("G3 schema", () => {
	it("accepts a valid cube line", () => {
		expect(validateLine(line())).toEqual([]);
	});

	it("accepts a proxy line carrying a style", () => {
		expect(
			validateLine(line({ status: "proxy", proxy_style: "custom" })),
		).toEqual([]);
	});

	it("rejects proxy_style on an authentic cube line (G3)", () => {
		const v = validateLine(line({ proxy_style: "faithful" }));
		expect(gatesOf(v)).toContain("G3");
		expect(v[0].message).toMatch(/forbidden/);
	});

	it("rejects a bad language code", () => {
		expect(gatesOf(validateLine(line({ language: "jp" })))).toContain("G3");
	});

	it("rejects unknown fields", () => {
		const v = validateLine(line({ price_usd: "0.25" }));
		expect(gatesOf(v)).toContain("G3");
		expect(v[0].message).toMatch(/unknown field price_usd/);
	});

	it("rejects foil:false — absent means nonFoil", () => {
		expect(gatesOf(validateLine(line({ foil: false })))).toContain("G3");
	});

	it("names the file and 1-based line in the message", () => {
		const v = validateLedger({
			cube: [line({ status: "foil" })],
			pending: [],
			setsCache: sets,
		});
		expect(v[0].message).toContain("cube.jsonl[1] Lightning Bolt");
	});
});

describe("G5 lifecycle (pending rules)", () => {
	it("accepts a pending line: authentic, uncertain", () => {
		expect(
			validateLine(pendingLine(), { file: "pending.jsonl", index: 1 }),
		).toEqual([]);
	});

	it("rejects a pending line carrying status proxy", () => {
		const v = validateLine(
			pendingLine({ status: "proxy", proxy_style: "faithful" }),
			{
				file: "pending.jsonl",
				index: 1,
			},
		);
		expect(gatesOf(v)).toContain("G5");
	});

	it("rejects proxy_style on a pending line", () => {
		const v = validateLine(pendingLine({ proxy_style: "faithful" }), {
			file: "pending.jsonl",
			index: 1,
		});
		expect(gatesOf(v)).toContain("G5");
	});
});

describe("G4 singleton", () => {
	it("rejects a duplicate scryfall_id within one file", () => {
		const v = validateLedger({
			cube: [line(), line()],
			pending: [],
			setsCache: sets,
		});
		expect(gatesOf(v)).toContain("G4");
	});

	it("accepts the same id in both files — the legal upgrade state", () => {
		const v = validateLedger({
			cube: [line()],
			pending: [
				pendingLine({
					scryfall_id: "id-bolt",
					name: "Lightning Bolt",
					set: "m10",
					color_category: "r",
					mana_value: 1,
					mana_cost: "{R}",
					rarity: "common",
					type_line: "Instant",
				}),
			],
			setsCache: sets,
		});
		expect(v).toEqual([]);
	});
});

describe("G6 set catalog", () => {
	it("rejects a set code missing from the cache", () => {
		const v = validateLedger({
			cube: [line({ set: "zzz" })],
			pending: [],
			setsCache: sets,
		});
		expect(gatesOf(v)).toContain("G6");
		expect(v.find((x) => x.gate === "G6").message).toMatch(/update-sets/);
	});
});

describe("G7 deterministic serialization", () => {
	it("round-trips: serialize → parse → serialize is stable, keys sorted", () => {
		const lines = [
			line({ name: "Anje", scryfall_id: "id-anje" }),
			line({
				name: "Bolt",
				scryfall_id: "id-bolt2",
				status: "proxy",
				proxy_style: "faithful",
				foil: true,
			}),
		];
		const text = serializeLedger(lines);
		expect(serializeLedger(parseJsonl(text, "t.jsonl"))).toBe(text);
		for (const l of parseJsonl(text, "t.jsonl")) {
			const keys = Object.keys(l);
			expect(keys).toEqual([...keys].sort());
		}
		expect(text.endsWith("\n")).toBe(true);
	});

	it("serializes the empty ledger to an empty file", () => {
		expect(serializeLedger([])).toBe("");
	});

	it("orders lines by (color_category, name) — categories as plain strings", () => {
		const text = serializeLedger([
			line({ name: "Avacyn's Pilgrim", color_category: "g", scryfall_id: "b" }),
			line({
				name: "Zuran Orb",
				color_category: "colorless",
				scryfall_id: "a",
			}),
		]);
		// "colorless" sorts before "g" as plain strings — COLOR_ORDER display
		// order would put g first; the ledger file does not
		expect(parseJsonl(text, "t.jsonl").map((l) => l.name)).toEqual([
			"Zuran Orb",
			"Avacyn's Pilgrim",
		]);
	});

	it("accepts file text matching the serialization, CRLF included", () => {
		const text = serializeLedger([line()]);
		expect(
			validateLedger({
				cube: [line()],
				pending: [],
				setsCache: sets,
				cubeText: text,
			}),
		).toEqual([]);
		expect(
			validateLedger({
				cube: [line()],
				pending: [],
				setsCache: sets,
				cubeText: text.replace(/\n/g, "\r\n"),
			}),
		).toEqual([]);
	});

	it("rejects drifted file text with G7", () => {
		const v = validateLedger({
			cube: [line()],
			pending: [],
			setsCache: sets,
			cubeText: `${JSON.stringify(line())}\n\n`,
		});
		expect(gatesOf(v)).toContain("G7");
	});
});

describe("G8 image overrides", () => {
	it("accepts an override that exists, resolving images/ against the images dir", () => {
		const dir = mkdtempSync(join(tmpdir(), "ledger-images-"));
		try {
			writeFileSync(join(dir, "bolt.jpg"), "junk");
			const v = validateLedger({
				cube: [line({ image: "images/bolt.jpg" })],
				pending: [],
				setsCache: sets,
				imagesDir: dir,
			});
			expect(v).toEqual([]);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("rejects an override that is missing on disk", () => {
		const dir = mkdtempSync(join(tmpdir(), "ledger-images-"));
		try {
			const v = validateLedger({
				cube: [line({ image: "images/nope.jpg" })],
				pending: [],
				setsCache: sets,
				imagesDir: dir,
			});
			expect(gatesOf(v)).toContain("G8");
			expect(v[0].message).toMatch(/does not exist/);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("rejects path escapes", () => {
		const v = validateLedger({
			cube: [line({ image: "images/../secrets.jpg" })],
			pending: [],
			setsCache: sets,
			imagesDir: join(tmpdir(), "ledger-images-empty"),
		});
		expect(gatesOf(v)).toContain("G8");
		expect(v[0].message).toMatch(/relative path under images/);
	});

	it("skips the check entirely when the images dir is absent", () => {
		const v = validateLedger({
			cube: [line({ image: "images/anything.jpg" })],
			pending: [],
			setsCache: sets,
			imagesDir: join(tmpdir(), "ledger-images-does-not-exist"),
		});
		expect(v).toEqual([]);
	});
});

describe("derived fields from Scryfall card objects", () => {
	it("derives a single-faced card", () => {
		const bolt = {
			name: "Lightning Bolt",
			mana_cost: "{R}",
			cmc: 1,
			colors: ["R"],
			type_line: "Instant",
			rarity: "common",
			finishes: ["nonfoil", "foil"],
		};
		expect(colorCategory(bolt)).toBe("r");
		expect(manaValue(bolt)).toBe(1);
		expect(manaCost(bolt)).toBe("{R}");
		expect(rarity(bolt)).toBe("common");
		expect(typeLine(bolt)).toBe("Instant");
		expect(canBeFoil(bolt)).toBe(true);
	});

	it("derives a double-faced card from its front face and joins face costs", () => {
		const closet = {
			name: "Walk-In Closet // Forgotten Cellar",
			cmc: 2,
			type_line: "Enchantment — Room // Enchantment — Room",
			card_faces: [
				{ colors: ["G"], mana_cost: "{2}{G}" },
				{ colors: ["G"], mana_cost: "{3}{G}{G}" },
			],
		};
		expect(colorCategory(closet)).toBe("g");
		expect(manaCost(closet)).toBe("{2}{G} // {3}{G}{G}");

		const sephiroth = {
			cmc: 2,
			type_line:
				"Legendary Creature — Human Avatar Soldier // Legendary Creature — Angel Nightmare Avatar",
			card_faces: [
				{ colors: ["B"], mana_cost: "{2}{B}" },
				{ colors: ["B"], mana_cost: "" },
			],
		};
		expect(colorCategory(sephiroth)).toBe("b");
		expect(manaCost(sephiroth)).toBe("{2}{B}");
	});

	it("derives a costless land and files spell//land MDFCs as lands", () => {
		const forest = {
			name: "Forest",
			cmc: 0,
			colors: [],
			type_line: "Land",
			finishes: ["nonfoil"],
		};
		expect(colorCategory(forest)).toBe("lands");
		expect(manaCost(forest)).toBe("");
		expect(canBeFoil(forest)).toBe(false);

		const sink = {
			name: "Sink into Stupor // Soporific Springs",
			cmc: 1,
			type_line: "Instant // Land",
			card_faces: [
				{ colors: ["U"], mana_cost: "{1}{U}{U}" },
				{ colors: [], mana_cost: "" },
			],
		};
		expect(colorCategory(sink)).toBe("lands");
	});

	it("derives multicolor from two colors and colorless from none", () => {
		expect(
			colorCategory({ colors: ["G", "B"], type_line: "Sorcery // Sorcery" }),
		).toBe("multicolor");
		expect(colorCategory({ colors: [], type_line: "Artifact" })).toBe(
			"colorless",
		);
	});
});

describe("validateLedger accepts generate.mjs output", () => {
	it("round-trips the generator's conformed lines through the gates", () => {
		const out = generate({
			cubeLines: [
				line(),
				line({
					name: "Sol Ring",
					scryfall_id: "id-sol",
					set: "leb",
					color_category: "colorless",
					mana_value: 1,
					mana_cost: "",
					rarity: "rare",
					type_line: "Artifact",
					status: "proxy",
					proxy_style: "faithful",
				}),
			],
			pendingLines: [pendingLine()],
			setsCache: sets,
		});
		expect(
			validateLedger({ cube: out.cube, pending: out.pending, setsCache: sets }),
		).toEqual([]);
	});
});
