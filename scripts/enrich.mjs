// The full-ledger audit (workflow.md § Integrity gates, § Verification
// workflow J). Run directly:
//   node scripts/enrich.mjs --offline
//   node scripts/enrich.mjs --changed [--base-ref origin/main]
//   node scripts/enrich.mjs --all
// Set LEDGER_DIR to audit a copied ledger tree (test seam); the images
// directory is always ROOT/images, matching validate.mjs and cube.mjs.
//
// Modes:
//   --offline  the local gates only (G3/G4/G5/G6/G7/G8) — no network
//   --changed  the local gates plus G1 resolution and G2 derived-field
//              equality for the lines that differ from the base ref
//              (added and modified lines re-resolve; removed lines are
//              skipped) — the CI mode
//   --all      the same checks over every line in both files (~539 lines
//              ≈ 1–2 min at the 100 ms Scryfall rate limit)
//
// The changed and all modes refuse a shallow clone first: git history is
// truncated there, so the base ref may not resolve and the audit could
// not tell what changed.
//
// Violations print one `error [Gx name] message` line each (plus the hint
// when present) and the audit exits 1 on any, 2 on usage or load errors,
// 4 on a network failure or the shallow-clone refusal. A clean run prints
//   audit ok: <mode>, <n> lines, <k> re-resolved, <ms>ms
// The audit is read-only — it never writes the ledger.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
	canBeFoil,
	colorCategory,
	manaCost,
	manaValue,
	rarity,
	typeLine,
} from "./lib/derive.mjs";
import { GATES, parseJsonl, validateLedger } from "./lib/schema.mjs";
import { getCardByPrinting } from "./lib/scryfall.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const IMAGES_DIR = join(ROOT, "images");

const MODES = ["changed", "all", "offline"];

const USAGE = `usage: node scripts/enrich.mjs <mode> [--base-ref REF]

modes (exactly one):
  --offline      local gates only — no network
  --changed      re-resolve the lines changed since the base ref (CI mode)
  --all          re-resolve every line in both ledger files
options:
  --base-ref REF the base to diff against in --changed (default origin/main)`;

/** A named-gate failure: printed as `error [Gx name] message` + hint. */
function gateError(gate, message, hint) {
	const err = new Error(message);
	err.gate = gate;
	err.name = GATES[gate] ?? gate;
	if (hint !== undefined) err.hint = hint;
	return err;
}

function usageError(message, hint) {
	return gateError("usage", message, hint);
}

/** A collected violation — the shape validateLedger returns. */
function violation(gate, message, hint) {
	const v = { gate, name: GATES[gate], message };
	if (hint !== undefined) v.hint = hint;
	return v;
}

/** A thrown structured error (gate/code) becomes a printable violation. */
function asViolation(err) {
	return violation(err.gate, err.message, err.hint);
}

function violationText(v) {
	const name = GATES[v.gate] ?? v.name ?? "error";
	let text = `error [${v.gate} ${name}] ${v.message}`;
	if (v.hint !== undefined) text += `\n       ↳ ${v.hint}`;
	return text;
}

// ---------------------------------------------------------------------------
// Git seams — overridable for tests; every call only reads

function git(args) {
	const r = spawnSync("git", args, { encoding: "utf8" });
	if (r.error) throw usageError(`git ${args[0]} failed: ${r.error.message}`);
	return r;
}

function defaultIsShallow() {
	const r = git(["rev-parse", "--is-shallow-repository"]);
	if (r.status !== 0)
		throw usageError(`cannot inspect the repository: ${r.stderr.trim()}`);
	return r.stdout.trim() === "true";
}

/**
 * The file's text at the base ref, or undefined when the path did not
 * exist there (a file added later audits every line it now holds). An
 * unresolvable ref or any other git failure is a usage error — a typo in
 * --base-ref must not silently degrade the audit into --all.
 */
function gitShowFile(ref, path) {
	const r = git(["show", `${ref}:${path}`]);
	if (r.status === 0) return r.stdout;
	if (r.stderr.includes("does not exist in")) return undefined;
	throw usageError(
		`cannot read ${path} at ${ref}: ${r.stderr.trim()}`,
		"fetch the base branch first, or pass --base-ref <ref>",
	);
}

// ---------------------------------------------------------------------------
// Changed-line extraction — the pure core of --changed, tested directly

function indexById(text, label) {
	const byId = new Map();
	for (const line of parseJsonl(text, label)) byId.set(line.scryfall_id, line);
	return byId;
}

/**
 * The scryfall_ids one file must re-resolve: ids in the head content
 * whose line is absent from or differs from the base content. Removed
 * lines have nothing left to check and are skipped.
 */
export function changedLineIds({ baseContent, headContent }) {
	const base = indexById(baseContent ?? "", "base");
	const head = indexById(headContent ?? "", "head");
	const ids = new Set();
	for (const [id, line] of head) {
		const before = base.get(id);
		if (before === undefined || JSON.stringify(before) !== JSON.stringify(line))
			ids.add(id);
	}
	return ids;
}

// ---------------------------------------------------------------------------
// Ledger loading — the read-only twin of cube.mjs's loader

function readOptional(ledgerDir, file) {
	try {
		return readFileSync(join(ledgerDir, file), "utf8");
	} catch (err) {
		if (err.code === "ENOENT") return undefined;
		throw usageError(`cannot read ${join(ledgerDir, file)}: ${err.message}`);
	}
}

function loadLedger(ledgerDir) {
	const cubeText = readOptional(ledgerDir, "cube.jsonl");
	if (cubeText === undefined)
		throw usageError(
			`cannot read ${join(ledgerDir, "cube.jsonl")}: file is missing`,
		);
	const pendingText = readOptional(ledgerDir, "pending.jsonl") ?? "";
	let setsCache = {};
	const setsText = readOptional(ledgerDir, "sets.json");
	if (setsText !== undefined) {
		try {
			setsCache = JSON.parse(setsText);
		} catch (err) {
			throw usageError(`cannot parse sets.json: ${err.message}`);
		}
	}
	const parse = (text, file) => {
		try {
			return parseJsonl(text, file);
		} catch (err) {
			throw gateError("G3", err.message);
		}
	};
	return {
		cubeText,
		cube: parse(cubeText, "cube.jsonl"),
		pendingText,
		pending: pendingText === "" ? [] : parse(pendingText, "pending.jsonl"),
		setsCache,
	};
}

// ---------------------------------------------------------------------------
// G1 resolution + G2 derived-field equality

/** The derived fields G2 compares, with the derive.mjs rule for each. */
const DERIVED_FIELDS = [
	["color_category", colorCategory],
	["mana_value", manaValue],
	["mana_cost", manaCost],
	["rarity", rarity],
	["type_line", typeLine],
];

function driftViolations(line, card, where) {
	const violations = [];
	for (const [field, derive] of DERIVED_FIELDS) {
		if (line[field] === undefined) continue; // G3 reports missing fields
		const expected = derive(card);
		if (line[field] !== expected)
			violations.push(
				violation(
					"G2",
					`${where}: ${field} expected ${expected}, stored ${line[field]}`,
				),
			);
	}
	if (line.foil === true && !canBeFoil(card))
		violations.push(
			violation(
				"G2",
				`${where}: foil expected false, stored true — ${line.set} #${line.collector_number} has finishes ${(card.finishes ?? []).join(", ") || "none"}`,
			),
		);
	return violations;
}

/**
 * Re-resolve the selected lines and collect their violations. Resolution
 * failures are collected per line so one bad printing does not hide the
 * rest; a network failure aborts — every later call would fail too.
 */
async function reResolve({ client, err, targets, total, violations }) {
	for (const [n, target] of targets.entries()) {
		if ((n + 1) % 50 === 0) err(`audit: ${n + 1}/${total} lines\n`);
		let card;
		try {
			card = await client.getCardByPrinting({
				set: target.line.set,
				collectorNumber: target.line.collector_number,
				lang: target.line.language,
			});
		} catch (resolution) {
			if (resolution.code === "network") throw resolution;
			violations.push(asViolation(resolution));
			continue;
		}
		const where = `${target.file}[${target.index}] ${target.line.name}`;
		if (card.id !== target.line.scryfall_id) {
			violations.push(
				violation(
					"G1",
					`${where}: resolves to scryfall_id ${card.id}, stored ${target.line.scryfall_id}`,
				),
			);
			continue;
		}
		violations.push(...driftViolations(target.line, card, where));
	}
}

/**
 * The lines to re-resolve, in file order: every line in --all, the lines
 * whose id differs from the base ref in --changed.
 */
function selectTargets({ ledger, mode, readBaseFile }) {
	const targets = [];
	const files = [
		["cube.jsonl", ledger.cube, ledger.cubeText],
		["pending.jsonl", ledger.pending, ledger.pendingText],
	];
	for (const [file, lines, headText] of files) {
		const ids =
			mode === "all"
				? undefined
				: changedLineIds({
						baseContent: readBaseFile(`ledger/${file}`),
						headContent: headText,
					});
		for (const [i, line] of lines.entries())
			if (ids === undefined || ids.has(line.scryfall_id))
				targets.push({ line, file, index: i + 1 });
	}
	return targets;
}

/**
 * The audit body, split from process interaction for testability: tests
 * call this with a stubbed Scryfall client, injected git seams
 * (isShallow, readBaseFile), a ledger directory, and output writers; the
 * module tail wires it to the real process. Returns the exit code.
 */
export async function audit({
	ledgerDir,
	mode,
	baseRef = "origin/main",
	client = { getCardByPrinting },
	out = (s) => process.stdout.write(s),
	err = (s) => process.stderr.write(s),
	imagesDir = IMAGES_DIR,
	isShallow = defaultIsShallow,
	readBaseFile = (path) => gitShowFile(baseRef, path),
}) {
	const startedAt = Date.now();
	try {
		if (!MODES.includes(mode))
			throw usageError(
				`mode must be one of ${MODES.join(" ")} — pass exactly one of --changed, --all, --offline, got ${mode}`,
				USAGE,
			);
		const ledger = loadLedger(ledgerDir);
		if (mode !== "offline" && isShallow()) {
			err(
				`${violationText(violation("G2", "shallow clone — git history is truncated, cannot audit reliably"))}\n`,
			);
			return 4;
		}
		const total = ledger.cube.length + ledger.pending.length;
		const violations = validateLedger({
			cube: ledger.cube,
			pending: ledger.pending,
			setsCache: ledger.setsCache,
			imagesDir,
			cubeText: ledger.cubeText,
			pendingText: ledger.pendingText,
		});
		let reResolved = 0;
		if (mode !== "offline") {
			const targets = selectTargets({ ledger, mode, readBaseFile });
			reResolved = targets.length;
			await reResolve({
				client,
				err,
				targets,
				total,
				violations,
			});
		}
		if (violations.length > 0) {
			for (const v of violations) err(`${violationText(v)}\n`);
			err(
				`${violations.length} violation${violations.length === 1 ? "" : "s"}\n`,
			);
			return 1;
		}
		out(
			`audit ok: ${mode}, ${total} lines, ${reResolved} re-resolved, ${Date.now() - startedAt}ms\n`,
		);
		return 0;
	} catch (caught) {
		err(`${violationText(caught)}\n`);
		if (caught.code === "network") return 4;
		return caught.gate === "usage" ? 2 : 1;
	}
}

// Thin direct-run wrapper: LEDGER_DIR env override (test seam), default
// ledger dir otherwise.
const invokedDirectly =
	process.argv[1] !== undefined &&
	import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
	let values;
	try {
		({ values } = parseArgs({
			args: process.argv.slice(2),
			options: {
				all: { type: "boolean" },
				changed: { type: "boolean" },
				offline: { type: "boolean" },
				"base-ref": { type: "string", default: "origin/main" },
			},
		}));
	} catch (caught) {
		console.error(`${violationText(usageError(caught.message, USAGE))}\n`);
		process.exitCode = 2;
	}
	if (values !== undefined) {
		const modes = MODES.filter((m) => values[m]);
		process.exitCode = await audit({
			ledgerDir: process.env.LEDGER_DIR ?? join(ROOT, "ledger"),
			mode: modes.length === 1 ? modes[0] : undefined,
			baseRef: values["base-ref"],
		});
	}
}
