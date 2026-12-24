// Shared ledger data model — the single source both scripts import so the
// schema, the gates, and the serialization cannot drift:
//   - enums and field order (DESIGN.md § Data model)
//   - line validation with gate tags (G3 schema, G5 lifecycle)
//   - per-file singleton (G4) and set-catalog (G6) checks
//   - the deterministic serializer the ledger is written in (G7)
//   - validateLedger(), the offline gate pipeline validate.mjs runs
//
// The ledger's on-disk format (verified byte-for-byte against
// ledger/cube.jsonl): one JSON object per line, keys sorted
// lexicographically, compact separators, lines ordered by
// (color_category, name, scryfall_id) with the category compared as a
// plain string and names with localeCompare, LF endings, trailing newline.
import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";

/** Card statuses. Binary — no tiers (DESIGN.md § Data model). */
export const STATUSES = ["proxy", "authentic"];

/** Proxy styles. Legal on proxy lines only. */
export const PROXY_STYLES = ["faithful", "custom"];

/** Scryfall rarities the ledger accepts. */
export const RARITIES = [
	"common",
	"uncommon",
	"rare",
	"mythic",
	"special",
	"bonus",
];

/**
 * Color categories in the page's display order; the array doubles as the
 * enum for G3. Note the display order is NOT the ledger file order — the
 * ledger sorts categories as plain strings (see ledgerOrder).
 */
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

/**
 * Scryfall language codes (https://scryfall.com/docs/api/languages),
 * frozen at 20 entries. Store the Card object's `lang` code, not the
 * printed face codes (ja, not jp).
 */
export const LANGUAGES = [
	"en",
	"es",
	"fr",
	"de",
	"it",
	"pt",
	"ja",
	"ko",
	"ru",
	"zhs",
	"zht",
	"he",
	"la",
	"grc",
	"ar",
	"sa",
	"ph",
	"qya",
	"dw",
	"tlh",
];

/**
 * Field order the generator projects lines into for src/data (and the full
 * set of fields G3 allows). Optional fields are simply absent when unset;
 * the ledger serializer re-sorts keys lexicographically on write.
 */
export const KEY_ORDER = [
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

/** Gate display names, keyed by gate tag — error lines read `error [G3 schema] …`. */
export const GATES = {
	G1: "exact-print",
	G2: "derived fields",
	G3: "schema",
	G4: "singleton",
	G5: "lifecycle",
	G6: "set catalog",
	G7: "deterministic serialization",
	G8: "image override exists",
};

const violation = (gate, message) => ({ gate, name: GATES[gate], message });

/**
 * Validate one ledger line against the schema (G3) and the static part of
 * the lifecycle gate (G5). Returns an array of structured violations —
 * empty means the line is valid. `file` must be "cube.jsonl" or
 * "pending.jsonl"; G5's pending rules key off it. `index` is the line
 * number shown in messages (pass 1-based from the CLI, 0-based internals
 * keep generate.mjs's historical messages).
 */
export function validateLine(line, { file = "cube.jsonl", index = 0 } = {}) {
	const violations = [];
	const where = `${file}[${index}] ${line?.name ?? "?"}`;
	const fail = (gate, message) => violations.push(violation(gate, message));

	if (!line || typeof line !== "object" || Array.isArray(line)) {
		fail("G3", `${where}: not a JSON object`);
		return violations;
	}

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
		if (empty) fail("G3", `${where}: missing ${k}`);
	}
	for (const k of Object.keys(line)) {
		if (!KEY_ORDER.includes(k))
			fail("G3", `unknown field ${k} on ${line.name}`);
	}

	if (line.status !== undefined && !STATUSES.includes(line.status))
		fail("G3", `${where}: bad status ${line.status}`);
	if (
		line.color_category !== undefined &&
		!COLOR_ORDER.includes(line.color_category)
	)
		fail("G3", `${where}: bad color_category ${line.color_category}`);
	if (line.rarity !== undefined && !RARITIES.includes(line.rarity))
		fail("G3", `${where}: bad rarity ${line.rarity}`);
	if (line.language !== undefined && !LANGUAGES.includes(line.language))
		fail(
			"G3",
			`${where}: bad language ${line.language} — not a Scryfall language code`,
		);
	if (
		line.proxy_style !== undefined &&
		!PROXY_STYLES.includes(line.proxy_style)
	)
		fail("G3", `${where}: bad proxy_style ${line.proxy_style}`);
	if (line.foil !== undefined && line.foil !== true)
		fail("G3", `${where}: foil must be true when present (absent = nonFoil)`);
	if (line.uncertain !== undefined && line.uncertain !== true)
		fail("G3", `${where}: uncertain must be true when present`);
	if (
		line.mana_value !== undefined &&
		(typeof line.mana_value !== "number" ||
			!Number.isFinite(line.mana_value) ||
			line.mana_value < 0)
	) {
		fail("G3", `${where}: mana_value must be a non-negative number`);
	}

	// G3 forbidden combos: proxy_style belongs on proxy lines only
	if (line.status === "authentic" && line.proxy_style !== undefined)
		fail("G3", `${where}: proxy_style forbidden on authentic lines`);

	// G5 static rules: a pending entry is a future cube line and is always
	// authentic — the proxy placeholder lives in the cube file
	if (file === "pending.jsonl") {
		if (line.status !== undefined && line.status !== "authentic")
			fail(
				"G5",
				`${where}: pending lines must be status authentic, got ${line.status}`,
			);
		if (line.proxy_style !== undefined)
			fail("G5", `${where}: proxy_style forbidden on pending lines`);
	}

	return violations;
}

/**
 * One line per scryfall_id within a file (G4). The same id in both files is
 * the legal upgrade state and is checked by running this once per file.
 */
export function checkSingleton(lines, file) {
	const seen = new Map();
	const violations = [];
	for (const line of lines) {
		const n = (seen.get(line.scryfall_id) ?? 0) + 1;
		seen.set(line.scryfall_id, n);
		if (n === 2)
			violations.push(
				violation(
					"G4",
					`${file}: duplicate scryfall_id ${line.scryfall_id} (${line.name})`,
				),
			);
	}
	return violations;
}

/** The (name, scryfall_id) tiebreak both file orders share. */
export const byNameThenId = (a, b) =>
	a.name.localeCompare(b.name) || a.scryfall_id.localeCompare(b.scryfall_id);

/**
 * Ledger file order: color_category compared as a plain string (b,
 * colorless, g, lands, multicolor, r, u, w — the order byte-verified in
 * ledger/cube.jsonl), then the shared name/id tiebreak.
 */
export const ledgerOrder = (a, b) =>
	(a.color_category < b.color_category
		? -1
		: a.color_category > b.color_category
			? 1
			: 0) || byNameThenId(a, b);

/**
 * Serialize lines into the ledger's deterministic JSONL text: sorted keys,
 * compact separators, ledgerOrder, LF line endings, trailing newline.
 * Empty input serializes to "" (pending.jsonl is a 0-byte file).
 * Assumes valid lines — validate first.
 */
export function serializeLedger(lines) {
	if (lines.length === 0) return "";
	const sorted = [...lines].sort(ledgerOrder);
	return `${sorted
		.map((line) => {
			const out = {};
			for (const k of Object.keys(line).sort()) out[k] = line[k];
			return JSON.stringify(out);
		})
		.join("\n")}\n`;
}

/** Parse JSONL text into line objects, skipping blank lines. */
export function parseJsonl(text, file) {
	return text
		.split("\n")
		.filter((l) => l.trim() !== "")
		.map((l) => {
			try {
				return JSON.parse(l);
			} catch (err) {
				throw new Error(`${file}: invalid JSON — ${err.message}`);
			}
		});
}

const normalizeEol = (text) => text.replace(/\r\n/g, "\n");

function checkSets(lists, setsCache) {
	const violations = [];
	for (const [file, lines] of lists) {
		for (const [i, line] of lines.entries()) {
			if (!setsCache[line.set])
				violations.push(
					violation(
						"G6",
						`${file}[${i + 1}] ${line.name}: set ${line.set} is not in sets.json — run "cube update-sets"`,
					),
				);
		}
	}
	return violations;
}

function checkSerialization(file, text, lines) {
	if (text === undefined) return [];
	if (normalizeEol(text) === serializeLedger(lines)) return [];
	return [
		violation(
			"G7",
			`${file} does not match its deterministic serialization — keys, line order, or line endings drifted`,
		),
	];
}

function checkImages(lists, imagesDir) {
	if (imagesDir === undefined) return [];
	const violations = [];
	const dirExists = existsSync(imagesDir);
	for (const [file, linesOfFile] of lists) {
		for (const [i, line] of linesOfFile.entries()) {
			if (line.image === undefined) continue;
			const rel = line.image.startsWith("images/")
				? line.image.slice("images/".length)
				: line.image;
			if (isAbsolute(line.image) || rel.split(/[\\/]/).includes("..")) {
				violations.push(
					violation(
						"G8",
						`${file}[${i + 1}] ${line.name}: image override must be a relative path under images/: ${line.image}`,
					),
				);
				continue;
			}
			// A missing images directory means no images to check, not an error
			if (!dirExists) continue;
			if (!existsSync(join(imagesDir, rel)))
				violations.push(
					violation(
						"G8",
						`${file}[${i + 1}] ${line.name}: image override does not exist on disk: ${line.image}`,
					),
				);
		}
	}
	return violations;
}

/**
 * Run every offline gate over both ledger files and return all violations.
 * Pass line arrays (exactly what generate.mjs produces) plus, for the G7
 * byte-compare, the raw file texts. `imagesDir` enables G8; a missing
 * images directory means no images to check, not an error.
 */
export function validateLedger({
	cube,
	pending,
	setsCache,
	imagesDir,
	cubeText,
	pendingText,
}) {
	const lists = [
		["cube.jsonl", cube],
		["pending.jsonl", pending],
	];
	const violations = [];
	for (const [file, lines] of lists) {
		for (const [i, line] of lines.entries())
			violations.push(...validateLine(line, { file, index: i + 1 }));
		violations.push(...checkSingleton(lines, file));
	}
	violations.push(...checkSets(lists, setsCache));
	violations.push(...checkSerialization("cube.jsonl", cubeText, cube));
	violations.push(...checkSerialization("pending.jsonl", pendingText, pending));
	violations.push(...checkImages(lists, imagesDir));
	return violations;
}
