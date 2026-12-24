// Offline integrity gates over the ledger files. Run directly:
//   node scripts/validate.mjs
// Sets LEDGER_DIR to validate a copied ledger tree (test seam); the images
// directory is always ROOT/images. Prints one `error [Gx name] message`
// line per violation and exits 1 on any; exits 0 with a one-line summary.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseJsonl, validateLedger } from "./lib/schema.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LEDGER_DIR = process.env.LEDGER_DIR ?? join(ROOT, "ledger");
const IMAGES_DIR = join(ROOT, "images");

const read = (file) => readFileSync(join(LEDGER_DIR, file), "utf8");

function loadJsonl(file) {
	try {
		return { text: read(file) };
	} catch (err) {
		return { error: `cannot read ${file}: ${err.message}` };
	}
}

function exitOnError(message) {
	console.error(message);
	process.exit(1);
}

const cube = loadJsonl("cube.jsonl");
if (cube.error) exitOnError(cube.error);
const pending = loadJsonl("pending.jsonl");
if (pending.error) exitOnError(pending.error);

let setsCache;
try {
	setsCache = JSON.parse(read("sets.json"));
} catch (err) {
	exitOnError(`cannot read sets.json: ${err.message}`);
}

const loadLines = (file, text) => {
	try {
		return parseJsonl(text, file);
	} catch (err) {
		console.error(`error [G3 schema] ${err.message}`);
		process.exit(1);
	}
};

const cubeLines = loadLines("cube.jsonl", cube.text);
const pendingLines = loadLines("pending.jsonl", pending.text);

const violations = validateLedger({
	cube: cubeLines,
	pending: pendingLines,
	setsCache,
	imagesDir: IMAGES_DIR,
	cubeText: cube.text,
	pendingText: pending.text,
});

if (violations.length > 0) {
	for (const v of violations)
		console.log(`error [${v.gate} ${v.name}] ${v.message}`);
	console.log(
		`${violations.length} violation${violations.length === 1 ? "" : "s"}`,
	);
	process.exit(1);
}
console.log(
	`ledger ok: cube.jsonl ${cubeLines.length} lines, pending.jsonl ${pendingLines.length} lines`,
);
