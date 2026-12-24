// Generates src/data/*.json from the ledger files. Run directly:
//   node scripts/generate.mjs
// The app build-time imports the output; page and data deploy as one artifact.
// Slices ledger/sets.json to the codes the ledger actually uses so the
// bundle stays lean.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	byNameThenId,
	COLOR_ORDER,
	checkSingleton,
	KEY_ORDER,
	parseJsonl,
	validateLine,
} from "./lib/schema.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LEDGER = join(ROOT, "ledger");

/** The cube title — single constant per the page spec § Header. */
export const TITLE = "MTG Cube Ledger";

// Display order for the page: categories as COLOR_ORDER, then the shared
// name/id tiebreak. (The ledger files themselves are serialized in
// ledgerOrder by schema.mjs — a different order.)
const byCategoryThenName = (a, b) =>
	COLOR_ORDER.indexOf(a.color_category) -
		COLOR_ORDER.indexOf(b.color_category) || byNameThenId(a, b);

function assertLine(line, file, i) {
	const [first] = validateLine(line, { file, index: i });
	if (first) throw new Error(first.message);
}

function conform(line) {
	const out = {};
	for (const k of KEY_ORDER) {
		if (line[k] !== undefined) out[k] = line[k];
	}
	return out;
}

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
		const [first] = checkSingleton(list, file);
		if (first) throw new Error(first.message);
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
		cubeLines: parseJsonl(
			readFileSync(join(LEDGER, "cube.jsonl"), "utf8"),
			"cube.jsonl",
		),
		pendingLines: parseJsonl(
			readFileSync(join(LEDGER, "pending.jsonl"), "utf8"),
			"pending.jsonl",
		),
		setsCache: JSON.parse(readFileSync(join(LEDGER, "sets.json"), "utf8")),
	});
	emit(out, join(ROOT, "src", "data"));
	console.log(
		`src/data: ${out.cube.length} cube, ${out.pending.length} pending, ${Object.keys(out.sets).length} sets`,
	);
}
