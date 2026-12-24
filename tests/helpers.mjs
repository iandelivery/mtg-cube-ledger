// Shared fixtures for the CLI behavior tests (cube-cli, pending-cli): a
// stubbed Scryfall client over a fixed card list, ledger line builders,
// and the tmp-ledger seed/run harness. Every test drives cubeMain() — the
// same surface the CLI wrapper calls — with the stubbed client and a
// seeded ledger dir in tmp, then asserts on the exit code, the
// stdout/stderr text, and the file bytes the command left behind.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cubeMain } from "../scripts/cube.mjs";
import { serializeLedger } from "../scripts/lib/schema.mjs";

export const sets = {
	m10: { name: "Magic 2010", icon_svg_uri: "https://example.com/m10.svg" },
	mh2: {
		name: "Modern Horizons 2",
		icon_svg_uri: "https://example.com/mh2.svg",
	},
	"2ed": {
		name: "Unlimited Edition",
		icon_svg_uri: "https://example.com/2ed.svg",
	},
	mom: {
		name: "March of the Machine",
		icon_svg_uri: "https://example.com/mom.svg",
	},
	neo: {
		name: "Kamigawa: Neon Dynasty",
		icon_svg_uri: "https://example.com/neo.svg",
	},
};

/** A Scryfall card object for the stub client. */
export const card = (over = {}) => ({
	id: "id-bolt",
	name: "Lightning Bolt",
	lang: "en",
	set: "m10",
	collector_number: "146",
	cmc: 1,
	mana_cost: "{R}",
	colors: ["R"],
	type_line: "Instant",
	rarity: "common",
	finishes: ["nonfoil", "foil"],
	...over,
});

export const STUB_CARDS = [
	card(),
	card({
		id: "id-archon",
		name: "Archon of Cruelty",
		set: "mh2",
		collector_number: "75",
		cmc: 8,
		mana_cost: "{6}{B}{B}",
		colors: ["B"],
		type_line: "Creature — Archon",
		rarity: "mythic",
		finishes: ["nonfoil"],
	}),
	card({
		id: "id-zuran",
		name: "Zuran Orb",
		set: "2ed",
		collector_number: "281",
		cmc: 0,
		mana_cost: "",
		colors: [],
		type_line: "Artifact",
		rarity: "common",
		finishes: ["nonfoil"],
	}),
	// Two Fblthp printings — the ambiguity fixture.
	card({
		id: "id-fblthp-mom",
		name: "Fblthp",
		set: "mom",
		collector_number: "435",
		cmc: 2,
		mana_cost: "{1}{U}",
		colors: ["U"],
		type_line: "Creature — Homunculus",
		rarity: "common",
		finishes: ["nonfoil"],
	}),
	card({
		id: "id-fblthp-2xm",
		name: "Fblthp",
		set: "mh2",
		collector_number: "296",
		cmc: 2,
		mana_cost: "{1}{U}",
		colors: ["U"],
		type_line: "Creature — Homunculus",
		rarity: "rare",
		finishes: ["nonfoil", "foil"],
	}),
	// The Japanese Lightning Bolt printing — the re-resolve fixture. The
	// stub prints it in the same set/number slot the stored line names.
	card({
		id: "id-bolt-ja",
		lang: "ja",
	}),
];

export const cubeLine = (over = {}) => ({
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

export const archonLine = () =>
	cubeLine({
		name: "Archon of Cruelty",
		scryfall_id: "id-archon",
		set: "mh2",
		collector_number: "75",
		status: "proxy",
		proxy_style: "faithful",
		color_category: "b",
		mana_value: 8,
		mana_cost: "{6}{B}{B}",
		rarity: "mythic",
		type_line: "Creature — Archon",
	});

/** A pending.jsonl intake line — status authentic, uncertain by default. */
export const pendingLine = (over = {}) => ({
	...cubeLine(over),
	uncertain: true,
});

/** The same line after pending verify — the uncertain flag is absent. */
export const verifiedLine = (over = {}) => {
	const line = pendingLine(over);
	delete line.uncertain;
	return line;
};

/** A stub Scryfall client over a fixed card list, recording every call. */
export function stubClient(cards = STUB_CARDS) {
	const calls = [];
	const shaped = (code, message) => {
		const err = new Error(message);
		err.gate = "G1";
		err.code = code;
		return err;
	};
	return {
		calls,
		async getCardByPrinting({ set, collectorNumber, lang = "en" }) {
			calls.push(["printing", set, collectorNumber, lang]);
			const hit = cards.find(
				(c) =>
					c.set === set &&
					c.collector_number === collectorNumber &&
					c.lang === lang,
			);
			if (!hit)
				throw shaped(
					"not_found",
					`no Scryfall card for ${set} ${collectorNumber} (${lang})`,
				);
			return hit;
		},
		async searchPrintings(name) {
			calls.push(["search", name]);
			return cards.filter((c) => c.name === name);
		},
		async getCardById(id) {
			calls.push(["id", id]);
			const hit = cards.find((c) => c.id === id);
			if (!hit) throw shaped("not_found", `no Scryfall card with id ${id}`);
			return hit;
		},
	};
}

/** Seed the tmp ledger dir with the given cube and pending lines. */
export function seedDir(dir, cube, pending = []) {
	writeFileSync(join(dir, "cube.jsonl"), serializeLedger(cube));
	writeFileSync(join(dir, "pending.jsonl"), serializeLedger(pending));
	writeFileSync(join(dir, "sets.json"), JSON.stringify(sets, null, "\t"));
}

/** Run cubeMain against the seeded dir, capturing stdout/stderr. */
export async function runCli(dir, argv, client, opts = {}) {
	const stdout = [];
	const stderr = [];
	const code = await cubeMain({
		argv,
		ledgerDir: dir,
		client,
		...opts,
		out: (s) => stdout.push(s),
		err: (s) => stderr.push(s),
	});
	return { code, stdout: stdout.join(""), stderr: stderr.join("") };
}

/** Sorted-key compact JSON, the ledger's line serialization. */
export function stableLine(line) {
	const out = {};
	for (const k of Object.keys(line).sort()) out[k] = line[k];
	return JSON.stringify(out);
}

/** The file text a seeded or written ledger file currently holds. */
export const readFile = (dir, file) => readFileSync(join(dir, file), "utf8");
