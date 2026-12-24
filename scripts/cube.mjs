// The cube CRUD CLI — the only write path for ledger/cube.jsonl
// (DESIGN.md § Data entry, workflow.md § Command surface). Run directly:
//   node scripts/cube.mjs <add|edit|remove|list> [...]
// Set LEDGER_DIR to run against a copied ledger tree (test seam); the
// images directory is always ROOT/images, matching validate.mjs.
//
// Every mutation runs the integrity gates in order (workflow.md § Integrity
// gates) and aborts on the first failure with the gate named:
//   error [Gx name] message
//        ↳ hint
// Exit codes: 1 resolution (G1), 2 validation (G2/G3/G6/G7/G8, usage),
// 3 lifecycle conflict (G4), 4 network. The file on disk is untouched until
// all gates pass: the full rewritten text is re-validated, then written to
// a temp file in the same directory and renamed over the target.
import { readFile, rename, writeFile } from "node:fs/promises";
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
import {
	checkSingleton,
	GATES,
	LANGUAGES,
	PROXY_STYLES,
	parseJsonl,
	STATUSES,
	serializeLedger,
	validateLedger,
	validateLine,
} from "./lib/schema.mjs";
import {
	getCardById,
	getCardByPrinting,
	searchPrintings,
} from "./lib/scryfall.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const IMAGES_DIR = join(ROOT, "images");

const USAGE = `usage: node scripts/cube.mjs <command> [args]

commands:
  cube add "<name>" [--set SET --collector N | --id <scryfall_id>]
           [--status proxy --proxy-style faithful|custom] [--lang CODE]
           [--owner NAME] [--foil] [--notes TEXT] [--image PATH] [--yes]
  cube edit <scryfall_id|name> [--set SET --collector N] [--lang CODE]
           [--status STATUS [--proxy-style STYLE]] [--foil true|false]
           [--owner NAME] [--notes TEXT] [--image PATH]
  cube remove <scryfall_id|name> --yes
  cube list [--owner O] [--status S] [--color C] [--set SET] [--lang L]
           [--uncertain] [--format table|count|jsonl]`;

/** A named-gate failure: printed as `error [Gx name] message` + hint. */
function gateError(gate, message, hint) {
	const err = new Error(message);
	err.gate = gate;
	if (hint !== undefined) err.hint = hint;
	return err;
}

/** Exit codes per workflow.md § Error shape. */
function exitCodeFor(err) {
	if (err.gate === "G1") return err.code === "network" ? 4 : 1;
	if (err.gate === "G4") return 3;
	return 2; // G2, G3, G6, G7, G8, usage
}

function usageError(message, hint) {
	const err = new Error(message);
	err.gate = "usage";
	err.name = "usage";
	if (hint !== undefined) err.hint = hint;
	return err;
}

function formatError(err) {
	const name = GATES[err.gate] ?? err.name ?? "error";
	let text = `error [${err.gate} ${name}] ${err.message}`;
	if (err.hint !== undefined) text += `\n       ↳ ${err.hint}`;
	if (err.candidates !== undefined)
		text += `\n${err.candidates.map((c, i) => `  ${i + 1}. ${c}`).join("\n")}`;
	return text;
}

async function fail(opts, err) {
	opts.err(`${formatError(err)}\n`);
	return exitCodeFor(err);
}

function parseArgv(argv, spec) {
	try {
		return parseArgs({ args: argv, allowPositionals: true, options: spec });
	} catch (err) {
		throw usageError(err.message, USAGE);
	}
}

const optionSpec = {
	add: {
		set: { type: "string" },
		collector: { type: "string" },
		id: { type: "string" },
		status: { type: "string" },
		"proxy-style": { type: "string" },
		lang: { type: "string" },
		owner: { type: "string" },
		foil: { type: "boolean" },
		notes: { type: "string" },
		image: { type: "string" },
		yes: { type: "boolean", default: false },
	},
	edit: {
		set: { type: "string" },
		collector: { type: "string" },
		status: { type: "string" },
		"proxy-style": { type: "string" },
		lang: { type: "string" },
		owner: { type: "string" },
		foil: { type: "string" },
		notes: { type: "string" },
		image: { type: "string" },
		yes: { type: "boolean", default: false },
	},
	remove: {
		yes: { type: "boolean", default: false },
	},
	list: {
		owner: { type: "string" },
		status: { type: "string" },
		color: { type: "string" },
		set: { type: "string" },
		lang: { type: "string" },
		uncertain: { type: "boolean", default: false },
		format: { type: "string", default: "table" },
	},
};

/** Drop keys with undefined values so the serializer never sees them. */
function defined(obj) {
	const out = {};
	for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v;
	return out;
}

/** Compact JSON with sorted keys — diff lines and list --format jsonl. */
function stableStringify(line) {
	const out = {};
	for (const k of Object.keys(line).sort()) out[k] = line[k];
	return JSON.stringify(out);
}

// ---------------------------------------------------------------------------
// Ledger loading

async function loadLedgerDir(ledgerDir) {
	const readOptional = async (file) => {
		try {
			return await readFile(join(ledgerDir, file), "utf8");
		} catch (err) {
			if (err.code === "ENOENT") return undefined;
			throw usageError(`cannot read ${join(ledgerDir, file)}: ${err.message}`);
		}
	};
	const cubeText = await readOptional("cube.jsonl");
	if (cubeText === undefined)
		throw usageError(
			`cannot read ${join(ledgerDir, "cube.jsonl")}: file is missing`,
		);
	const pendingText = (await readOptional("pending.jsonl")) ?? "";
	let setsCache;
	const setsText = await readOptional("sets.json");
	if (setsText !== undefined) {
		try {
			setsCache = JSON.parse(setsText);
		} catch (err) {
			throw usageError(`cannot parse sets.json: ${err.message}`);
		}
	}
	return {
		cubeText,
		cube: parseJsonl(cubeText, "cube.jsonl"),
		pendingText,
		pending: pendingText === "" ? [] : parseJsonl(pendingText, "pending.jsonl"),
		setsCache: setsCache ?? {},
	};
}

// ---------------------------------------------------------------------------
// Scryfall resolution (G1)

/** Scryfall errors already carry the G1 tag and a code; keep their shape. */
function resolutionError(err) {
	if (err.gate === "G1") return err;
	throw err;
}

function ambiguousError(message, candidateLines, hint) {
	const err = gateError("G1", message, hint);
	err.candidates = candidateLines;
	return err;
}

/**
 * Resolve a bare name to exactly one printing (G1). Zero matches and
 * multiple matches are both failures; multiple prints a numbered candidate
 * list of printing name/set/cn/lang.
 */
async function resolveByName(client, name, lang) {
	let candidates;
	try {
		candidates = await client.searchPrintings(name);
	} catch (err) {
		throw resolutionError(err);
	}
	if (lang !== undefined)
		candidates = candidates.filter((c) => c.lang === lang);
	if (candidates.length === 0) {
		const suffix = lang !== undefined ? ` in language ${lang}` : "";
		throw gateError(
			"G1",
			`no Scryfall printing named "${name}"${suffix}`,
			"check the spelling on scryfall.com, or pass --set SET --collector N",
		);
	}
	if (candidates.length > 1) {
		throw ambiguousError(
			`${candidates.length} printings of "${name}" found — name resolution needs exactly one`,
			candidates.map(
				(c) => `${c.name} [${c.set} #${c.collector_number}] (${c.lang})`,
			),
			"re-run with --set SET --collector N --lang CODE, or --id <scryfall_id>",
		);
	}
	return candidates[0];
}

async function resolvePrinting(client, { set, collectorNumber, lang }) {
	try {
		return await client.getCardByPrinting({ set, collectorNumber, lang });
	} catch (err) {
		throw resolutionError(err);
	}
}

async function resolveById(client, id) {
	try {
		return await client.getCardById(id);
	} catch (err) {
		throw resolutionError(err);
	}
}

/**
 * Resolve the cube line a key (scryfall_id or name) refers to. Name keys
 * must match exactly one cube line; the candidate list carries the id, the
 * unambiguous form.
 */
function resolveLedgerLine(cube, key) {
	const byId = cube.filter((l) => l.scryfall_id === key);
	if (byId.length === 1) return byId[0];
	const byName = cube.filter((l) => l.name === key);
	if (byName.length === 1) return byName[0];
	if (byName.length > 1) {
		throw ambiguousError(
			`${byName.length} cube lines match "${key}" — name resolution needs exactly one`,
			byName.map(
				(l) =>
					`${l.name} [${l.set} #${l.collector_number}] (${l.language}) ${l.scryfall_id}`,
			),
			"re-run with the scryfall_id",
		);
	}
	throw gateError(
		"G1",
		`no cube line with scryfall_id or name "${key}"`,
		'run "cube list --format jsonl" and key off scryfall_id',
	);
}

// ---------------------------------------------------------------------------
// Up-front flag rules — refused before any network call

function checkPrintingPair(values) {
	if (
		values.id !== undefined &&
		(values.set !== undefined || values.collector !== undefined)
	)
		throw usageError(
			"--id and --set/--collector are different resolution modes — pass one",
		);
	if ((values.set === undefined) !== (values.collector === undefined))
		throw usageError("--set and --collector go together");
}

function checkLangFlag(lang) {
	if (lang !== undefined && !LANGUAGES.includes(lang))
		throw gateError(
			"G3",
			`bad language ${lang} — not a Scryfall language code`,
			`one of: ${LANGUAGES.join(" ")}`,
		);
}

/**
 * Status/proxy-style combinations. A half-flipped line would fail the
 * schema gate (proxy_style forbidden on non-proxy lines), so refuse the
 * combo here: --status proxy needs a style in the same command, and
 * --proxy-style needs the line to end proxy.
 */
function checkStatusFlags(values, currentStatus) {
	if (values.status !== undefined && !STATUSES.includes(values.status))
		throw gateError(
			"G3",
			`bad status ${values.status} — expected ${STATUSES.join("|")}`,
		);
	if (
		values["proxy-style"] !== undefined &&
		!PROXY_STYLES.includes(values["proxy-style"])
	)
		throw gateError(
			"G3",
			`bad proxy_style ${values["proxy-style"]} — expected ${PROXY_STYLES.join("|")}`,
		);
	const endsProxy = (values.status ?? currentStatus ?? "authentic") === "proxy";
	if (values.status === "proxy" && values["proxy-style"] === undefined)
		throw gateError(
			"G3",
			"--status proxy requires --proxy-style in the same command",
			"pass --proxy-style faithful or --proxy-style custom",
		);
	if (values["proxy-style"] !== undefined && !endsProxy)
		throw gateError(
			"G3",
			"--proxy-style requires --status proxy — the line does not end proxy",
		);
}

function foilFlagForEdit(raw) {
	if (raw === "true") return true;
	if (raw === "false") return false;
	throw usageError(`--foil takes true or false, got ${JSON.stringify(raw)}`);
}

// ---------------------------------------------------------------------------
// Candidate line construction (G2 — derived fields from the resolved card)

function cardIdentity(card) {
	return defined({
		name: card.name,
		scryfall_id: card.id,
		set: card.set,
		collector_number: card.collector_number,
		language: card.lang,
		color_category: colorCategory(card),
		mana_value: manaValue(card),
		mana_cost: manaCost(card),
		rarity: rarity(card),
		type_line: typeLine(card),
	});
}

function checkFoilAgainstPrinting(line, card) {
	if (line.foil === true && !canBeFoil(card))
		throw gateError(
			"G2",
			`${line.name}: foil flag but ${line.set} #${line.collector_number} has finishes ${(card.finishes ?? []).join(", ") || "none"}`,
			"drop --foil — this printing has no foil finish",
		);
}

function checkSetCatalog(line, setsCache) {
	if (setsCache[line.set] === undefined)
		throw gateError(
			"G6",
			`${line.name}: set ${line.set} is not in sets.json — run "cube update-sets"`,
		);
}

/** Fields the user owns; absent flags keep the stored value on edit. */
function userFields(flags, existing, proxyStyle) {
	const status = flags.status ?? existing?.status ?? "authentic";
	return defined({
		status,
		proxy_style:
			status === "proxy" ? (proxyStyle ?? existing?.proxy_style) : undefined,
		foil: flags.foil ?? existing?.foil,
		image: flags.image ?? existing?.image,
		owner: flags.owner ?? existing?.owner,
		notes: flags.notes ?? existing?.notes,
		// No edit flag in PR2's surface — carried over so an unrelated edit
		// never loses the recorded doubt.
		uncertain: existing?.uncertain,
	});
}

/** Build the full candidate line, then check it in gate order. */
function buildCandidateLine({ card, flags, existing, setsCache, proxyStyle }) {
	const line = defined({
		...cardIdentity(card),
		...userFields(flags, existing, proxyStyle),
	});
	checkFoilAgainstPrinting(line, card);
	checkSetCatalog(line, setsCache);
	return line;
}

/** A schema check on the candidate alone, before the file-level gates. */
function checkCandidateSchema(line, index) {
	const [first] = validateLine(line, { file: "cube.jsonl", index });
	if (first) throw gateError(first.gate, first.message);
}

// ---------------------------------------------------------------------------
// The gate pipeline + atomic write

/**
 * Re-validate the full resulting ledger through schema.mjs's gates, then
 * write a temp file in the same directory and rename it over cube.jsonl.
 * On any gate failure the original file is untouched and nothing partial
 * is written.
 */
async function gateAndWrite({
	ledgerDir,
	imagesDir,
	cube,
	pending,
	pendingText,
	setsCache,
}) {
	const text = serializeLedger(cube);
	const violations = [
		...checkSingleton(cube, "cube.jsonl"),
		...validateLedger({
			cube,
			pending,
			setsCache,
			imagesDir,
			cubeText: text,
			pendingText,
		}),
	];
	if (violations.length > 0) {
		const v = violations[0];
		throw gateError(v.gate, v.message);
	}
	const tmp = join(ledgerDir, ".cube.jsonl.tmp");
	await writeFile(tmp, text);
	await rename(tmp, join(ledgerDir, "cube.jsonl"));
}

function changedFields(oldLine, newLine) {
	const keys = [
		...new Set([...Object.keys(oldLine), ...Object.keys(newLine)]),
	].sort();
	const changes = [];
	for (const k of keys) {
		const a = oldLine[k];
		const b = newLine[k];
		if (a !== b)
			changes.push(
				`${k}: ${a === undefined ? "(unset)" : a} → ${b === undefined ? "(unset)" : b}`,
			);
	}
	return changes;
}

function printDiff(out, oldLine, newLine) {
	if (oldLine !== undefined) out(`- ${stableStringify(oldLine)}\n`);
	if (newLine !== undefined) out(`+ ${stableStringify(newLine)}\n`);
	if (oldLine !== undefined && newLine !== undefined) {
		const changes = changedFields(oldLine, newLine);
		if (changes.length > 0) out(`~ ${changes.join(", ")}\n`);
	}
}

function commitMessage(action, line, { includeOwner }) {
	const trailers = [`Id: ${line.scryfall_id}`];
	if (includeOwner && line.owner !== undefined)
		trailers.push(`Owner: ${line.owner}`);
	return `ledger(${action}): ${line.name} [${line.set} #${line.collector_number}]\n\n${trailers.join("\n")}\n`;
}

// ---------------------------------------------------------------------------
// Commands

async function runAdd({ argv, ledgerDir, imagesDir, client, ledger, out }) {
	const { values, positionals } = parseArgv(argv, optionSpec.add);
	const name = positionals[1];
	if (name === undefined) throw usageError("cube add needs a card name", USAGE);
	checkPrintingPair(values);
	checkLangFlag(values.lang);
	checkStatusFlags(values, undefined);

	let card;
	if (values.id !== undefined) {
		card = await resolveById(client, values.id);
	} else if (values.set !== undefined) {
		card = await resolvePrinting(client, {
			set: values.set,
			collectorNumber: values.collector,
			lang: values.lang,
		});
	} else {
		card = await resolveByName(client, name, values.lang);
	}

	const flags = {
		status: values.status,
		foil: values.foil,
		image: values.image,
		owner: values.owner,
		notes: values.notes,
	};
	const line = buildCandidateLine({
		card,
		flags,
		existing: undefined,
		setsCache: ledger.setsCache,
		proxyStyle: values["proxy-style"],
	});
	checkCandidateSchema(line, ledger.cube.length + 1);
	if (ledger.cube.some((l) => l.scryfall_id === line.scryfall_id))
		throw gateError(
			"G4",
			`duplicate scryfall_id ${line.scryfall_id} — ${line.name} is already in cube.jsonl`,
			"the cube is singleton; use cube edit to change the existing line",
		);

	await gateAndWrite({
		ledgerDir,
		imagesDir,
		cube: [...ledger.cube, line],
		pending: ledger.pending,
		pendingText: ledger.pendingText,
		setsCache: ledger.setsCache,
	});
	printDiff(out, undefined, line);
	out(`\n${commitMessage("add", line, { includeOwner: true })}`);
	return 0;
}

async function runEdit({ argv, ledgerDir, imagesDir, client, ledger, out }) {
	const { values, positionals } = parseArgv(argv, optionSpec.edit);
	const key = positionals[1];
	if (key === undefined)
		throw usageError("cube edit needs a scryfall_id or name", USAGE);
	checkPrintingPair(values);
	checkLangFlag(values.lang);

	const existing = resolveLedgerLine(ledger.cube, key);
	checkStatusFlags(values, existing.status);
	const foilFlag =
		values.foil === undefined ? undefined : foilFlagForEdit(values.foil);

	// Every edit re-resolves the printing and re-derives (G1 + G2): the
	// printing flags target a new printing when present, the stored one
	// otherwise.
	const card = await resolvePrinting(client, {
		set: values.set ?? existing.set,
		collectorNumber: values.collector ?? existing.collector_number,
		lang: values.lang ?? existing.language,
	});

	const flags = {
		status: values.status,
		foil: foilFlag,
		image: values.image,
		owner: values.owner,
		notes: values.notes,
	};
	const line = buildCandidateLine({
		card,
		flags,
		existing,
		setsCache: ledger.setsCache,
		proxyStyle: values["proxy-style"],
	});
	checkCandidateSchema(line, ledger.cube.indexOf(existing) + 1);

	// The old line is replaced — including when a printing edit changes
	// scryfall_id. The new id must not collide with another line (G4).
	if (
		ledger.cube.some(
			(l) => l.scryfall_id === line.scryfall_id && l !== existing,
		)
	)
		throw gateError(
			"G4",
			`duplicate scryfall_id ${line.scryfall_id} — another cube line already has it`,
		);

	const cube = ledger.cube.map((l) => (l === existing ? line : l));
	if (serializeLedger(cube) === serializeLedger(ledger.cube)) {
		out("no changes\n");
		return 0;
	}
	await gateAndWrite({
		ledgerDir,
		imagesDir,
		cube,
		pending: ledger.pending,
		pendingText: ledger.pendingText,
		setsCache: ledger.setsCache,
	});
	printDiff(out, existing, line);
	const ownerChanged =
		flags.owner !== undefined && flags.owner !== existing.owner;
	out(`\n${commitMessage("edit", line, { includeOwner: ownerChanged })}`);
	return 0;
}

async function runRemove({ argv, ledgerDir, imagesDir, ledger, out }) {
	const { values, positionals } = parseArgv(argv, optionSpec.remove);
	const key = positionals[1];
	if (key === undefined)
		throw usageError("cube remove needs a scryfall_id or name", USAGE);
	const existing = resolveLedgerLine(ledger.cube, key);
	if (!values.yes)
		throw usageError(
			"cube remove requires --yes (destructive)",
			`would remove: ${existing.name} [${existing.set} #${existing.collector_number}] (${existing.language})`,
		);
	const pendingTwin = ledger.pending.find(
		(l) => l.scryfall_id === existing.scryfall_id,
	);
	if (pendingTwin !== undefined)
		out(
			`warning: ${pendingTwin.name} also exists in pending.jsonl (upgrade state) — the pending line survives; it will insert fresh at install\n`,
		);

	const cube = ledger.cube.filter((l) => l !== existing);
	await gateAndWrite({
		ledgerDir,
		imagesDir,
		cube,
		pending: ledger.pending,
		pendingText: ledger.pendingText,
		setsCache: ledger.setsCache,
	});
	printDiff(out, existing, undefined);
	out(`\n${commitMessage("remove", existing, { includeOwner: false })}`);
	return 0;
}

const LIST_COLUMNS = [
	["name", "name"],
	["printing", "set#cn"],
	["status", "status"],
	["lang", "lang"],
	["owner", "owner"],
];

function listTable(cards) {
	const rows = cards.map((l) => ({
		name: l.name,
		printing: `${l.set} #${l.collector_number}`,
		status: l.status,
		lang: l.language ?? "en",
		owner: l.owner ?? "",
	}));
	const width = (key) =>
		Math.max(key.length, ...rows.map((r) => r[key].length));
	const lines = [
		LIST_COLUMNS.map(([key, head]) => head.padEnd(width(key))).join("  "),
	];
	for (const r of rows)
		lines.push(
			LIST_COLUMNS.map(([key], i) =>
				i === LIST_COLUMNS.length - 1 ? r[key] : r[key].padEnd(width(key)),
			).join("  "),
		);
	return `${lines.join("\n")}\n`;
}

async function runList({ argv, ledger, out }) {
	const { values } = parseArgv(argv, optionSpec.list);
	const format = values.format;
	if (!["table", "count", "jsonl"].includes(format))
		throw usageError(
			`--format takes table, count, or jsonl — got ${format}`,
			USAGE,
		);

	let cards = ledger.cube;
	if (values.owner !== undefined)
		cards = cards.filter((l) => l.owner === values.owner);
	if (values.status !== undefined)
		cards = cards.filter((l) => l.status === values.status);
	if (values.color !== undefined)
		cards = cards.filter((l) => l.color_category === values.color);
	if (values.set !== undefined)
		cards = cards.filter((l) => l.set === values.set);
	if (values.lang !== undefined)
		cards = cards.filter((l) => (l.language ?? "en") === values.lang);
	if (values.uncertain) cards = cards.filter((l) => l.uncertain === true);

	if (format === "count") out(`${cards.length}\n`);
	else if (format === "jsonl")
		for (const l of cards) out(`${stableStringify(l)}\n`);
	else out(listTable(cards));
	return 0;
}

/**
 * The CLI body, split from process interaction for testability: tests call
 * this with an injected client (the Scryfall seam), a ledger directory, and
 * output writers; the module tail wires it to the real process.
 * Returns the process exit code.
 */
export async function cubeMain({
	argv,
	ledgerDir,
	imagesDir = IMAGES_DIR,
	client = { getCardByPrinting, searchPrintings, getCardById },
	out = (s) => process.stdout.write(s),
	err = (s) => process.stderr.write(s),
}) {
	const opts = { argv, ledgerDir, imagesDir, client, out, err };
	if (argv.length === 0)
		return fail(opts, usageError("a command is required", USAGE));
	const command = argv[0];
	if (!["add", "edit", "remove", "list"].includes(command))
		return fail(opts, usageError(`unknown command "${command}"`, USAGE));
	try {
		const ledger = await loadLedgerDir(ledgerDir);
		if (command === "add") return await runAdd({ ...opts, ledger });
		if (command === "edit") return await runEdit({ ...opts, ledger });
		if (command === "remove") return await runRemove({ ...opts, ledger });
		return await runList({ argv: argv.slice(1), ledger, out });
	} catch (caught) {
		return fail(opts, caught);
	}
}

// Thin direct-run wrapper: LEDGER_DIR env override (test seam), default
// ledger dir otherwise.
const invokedDirectly =
	process.argv[1] !== undefined &&
	import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
	const ledgerDir = process.env.LEDGER_DIR ?? join(ROOT, "ledger");
	process.exitCode = await cubeMain({ argv: process.argv.slice(2), ledgerDir });
}
