// Generates src/data/*.json from the ledger files. Run directly:
//   node scripts/generate.mjs
// The app build-time imports the output; page and data deploy as one artifact.
// Slices ledger/sets.json to the codes the ledger actually uses so the
// bundle stays lean.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LEDGER = join(ROOT, "ledger");

/** The cube title — single constant per the page spec § Header. */
export const TITLE = "MTG Cube Ledger";

export const COLOR_ORDER = [
	"w",
	"u",
	"b",
	"r",
	"g",
	"multicolor",
	"colorless",
	"lands",
];
const COLOR_SET = new Set(COLOR_ORDER);
const RARITIES = new Set([
	"common",
	"uncommon",
	"rare",
	"mythic",
	"special",
	"bonus",
]);

const KEY_ORDER = [
	"name",
	"scryfall_id",
	"set",
	"collector_number",
	"status",
	"proxy_style",
	"foil",
	"image",
	"language",
	"owner",
	"uncertain",
	"color_category",
	"mana_value",
	"mana_cost",
	"rarity",
	"type_line",
	"notes",
];

function parseJsonl(file) {
	return readFileSync(file, "utf8")
		.split("\n")
		.filter((l) => l.trim() !== "")
		.map((l) => JSON.parse(l));
}

function assertLine(line, file, i) {
	const where = `${file}[${i}] ${line.name ?? "?"}`;
	const required = [
		"name",
		"scryfall_id",
		"set",
		"collector_number",
		"status",
		"language",
		"color_category",
		"mana_value",
		"mana_cost",
		"rarity",
		"type_line",
	];
	for (const k of required) {
		// mana_cost may be "" on costless cards (lands); every other required
		// field must be non-empty
		const empty =
			k === "mana_cost"
				? line[k] === undefined || line[k] === null
				: line[k] === undefined || line[k] === null || line[k] === "";
		if (empty) throw new Error(`${where}: missing ${k}`);
	}
	if (line.status !== "proxy" && line.status !== "authentic")
		throw new Error(`${where}: bad status ${line.status}`);
	if (!COLOR_SET.has(line.color_category))
		throw new Error(`${where}: bad color_category ${line.color_category}`);
	if (!RARITIES.has(line.rarity))
		throw new Error(`${where}: bad rarity ${line.rarity}`);
	if (
		line.status === "proxy" &&
		line.proxy_style &&
		line.proxy_style !== "faithful" &&
		line.proxy_style !== "custom"
	) {
		throw new Error(`${where}: bad proxy_style ${line.proxy_style}`);
	}
	if (line.foil !== undefined && line.foil !== true) {
		throw new Error(
			`${where}: foil must be true when present (absent = nonFoil)`,
		);
	}
	if (line.status === "authentic" && line.proxy_style !== undefined) {
		throw new Error(`${where}: proxy_style forbidden on authentic lines`);
	}
	if (line.mana_value < 0) throw new Error(`${where}: negative mana_value`);
}

function conform(line) {
	const out = {};
	for (const k of KEY_ORDER) {
		if (line[k] !== undefined) out[k] = line[k];
	}
	for (const k of Object.keys(line)) {
		if (!KEY_ORDER.includes(k))
			throw new Error(`unknown field ${k} on ${line.name}`);
	}
	return out;
}

const byCategoryThenName = (a, b) =>
	COLOR_ORDER.indexOf(a.color_category) -
		COLOR_ORDER.indexOf(b.color_category) ||
	a.name.localeCompare(b.name) ||
	a.scryfall_id.localeCompare(b.scryfall_id);

export function generate({ cubeLines, pendingLines, setsCache }) {
	const cube = cubeLines.map((l, i) => {
		assertLine(l, "cube.jsonl", i);
		return conform(l);
	});
	const pending = pendingLines.map((l, i) => {
		assertLine(l, "pending.jsonl", i);
		return conform(l);
	});
	for (const [file, list] of [
		["cube.jsonl", cube],
		["pending.jsonl", pending],
	]) {
		const ids = list.map((l) => l.scryfall_id);
		if (new Set(ids).size !== ids.length)
			throw new Error(`${file}: duplicate scryfall_id`);
	}
	cube.sort(byCategoryThenName);
	pending.sort(byCategoryThenName);

	const usedSets = new Set([...cube, ...pending].map((l) => l.set));
	const sets = {};
	for (const code of [...usedSets].sort()) {
		const s = setsCache[code];
		if (!s)
			throw new Error(
				`sets.json is missing a set the ledger uses: ${code} — run "cube update-sets"`,
			);
		sets[code] = s;
	}
	return { cube, pending, sets };
}

export function emit({ cube, pending, sets }, outDir) {
	const write = (name, value) => {
		writeFileSync(join(outDir, name), `${JSON.stringify(value, null, 2)}\n`);
	};
	mkdirSync(outDir, { recursive: true });
	write("cube.json", cube);
	write("pending.json", pending);
	write("sets.json", sets);
	write("meta.json", { title: TITLE });
}

const isMain =
	process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
	const out = generate({
		cubeLines: parseJsonl(join(LEDGER, "cube.jsonl")),
		pendingLines: parseJsonl(join(LEDGER, "pending.jsonl")),
		setsCache: JSON.parse(readFileSync(join(LEDGER, "sets.json"), "utf8")),
	});
	emit(out, join(ROOT, "src", "data"));
	console.log(
		`src/data: ${out.cube.length} cube, ${out.pending.length} pending, ${Object.keys(out.sets).length} sets`,
	);
}
