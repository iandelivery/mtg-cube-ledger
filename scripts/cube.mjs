// The ledger CLI — the only write path for ledger/cube.jsonl and
// ledger/pending.jsonl (DESIGN.md § Data entry, workflow.md § Command
// surface). Run directly:
//   node scripts/cube.mjs <add|edit|remove|list|pending ...> [...]
// Set LEDGER_DIR to run against a copied ledger tree (test seam); the
// images directory is always ROOT/images, matching validate.mjs.
//
// Every mutation runs the integrity gates in order (workflow.md § Integrity
// gates) and aborts on the first failure with the gate named:
//   error [Gx name] message
//        ↳ hint
// Exit codes: 1 resolution (G1), 2 validation (G2/G3/G6/G7/G8, usage),
// 3 lifecycle conflict (G4/G5), 4 network. No file on disk is touched
// until all gates pass: the full rewritten texts are re-validated, then
// written to temp files in the same directory and renamed over the
// targets — pending install rewrites both files as one transaction.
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
           [--uncertain] [--format table|count|jsonl]
  pending add "<name>" [--set SET --collector N | --id <scryfall_id>]
             [--lang CODE] [--owner NAME] [--notes TEXT] [--verified]
  pending edit <scryfall_id|name> [--set SET --collector N] [--lang CODE]
             [--foil true|false] [--owner NAME] [--notes TEXT] [--image PATH]
  pending verify <scryfall_id|name>
  pending reject <scryfall_id|name> --reason TEXT
  pending install <scryfall_id|name> [--force]
  pending list [--uncertain] [--owner O] [--format table|count|jsonl]`;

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
	if (err.gate === "G4" || err.gate === "G5") return 3; // lifecycle conflict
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
	"pending-add": {
		set: { type: "string" },
		collector: { type: "string" },
		id: { type: "string" },
		lang: { type: "string" },
		owner: { type: "string" },
		notes: { type: "string" },
		verified: { type: "boolean", default: false },
	},
	"pending-edit": {
		set: { type: "string" },
		collector: { type: "string" },
		lang: { type: "string" },
		foil: { type: "string" },
		owner: { type: "string" },
		notes: { type: "string" },
		image: { type: "string" },
	},
	"pending-verify": {},
	"pending-reject": {
		reason: { type: "string" },
	},
	"pending-install": {
		force: { type: "boolean", default: false },
	},
	"pending-list": {
		owner: { type: "string" },
		uncertain: { type: "boolean", default: false },
		format: { type: "string", default: "table" },
	},
};

// The cube/pending delta for the shared add/edit/list flows: which option
// spec parses the argv, which ledger array holds the lines, which file the
// lines belong to, and what the commit scope is called.
const ADD_TARGETS = {
	cube: {
		spec: optionSpec.add,
		lines: "cube",
		noun: "cube",
		file: "cube.jsonl",
		action: "add",
		dupHint: "the cube is singleton; use cube edit to change the existing line",
	},
	pending: {
		spec: optionSpec["pending-add"],
		lines: "pending",
		noun: "pending",
		file: "pending.jsonl",
		action: "pending-add",
		dupHint: "use pending edit to change the existing pending line",
		// G5: a pending entry is an untrusted purchase — uncertain until
		// --verified says the physical card was checked.
		defaultUncertain: true,
	},
};

const EDIT_TARGETS = {
	cube: {
		spec: optionSpec.edit,
		lines: "cube",
		noun: "cube",
		file: "cube.jsonl",
		action: "edit",
	},
	pending: {
		spec: optionSpec["pending-edit"],
		lines: "pending",
		noun: "pending",
		file: "pending.jsonl",
		action: "pending-edit",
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
 * Resolve the line a key (scryfall_id or name) refers to, within one
 * file's lines. Name keys must match exactly one line; the candidate list
 * carries the id, the unambiguous form.
 */
function resolveLedgerLine(lines, noun, key) {
	const byId = lines.filter((l) => l.scryfall_id === key);
	if (byId.length === 1) return byId[0];
	const byName = lines.filter((l) => l.name === key);
	if (byName.length === 1) return byName[0];
	if (byName.length > 1) {
		throw ambiguousError(
			`${byName.length} ${noun} lines match "${key}" — name resolution needs exactly one`,
			byName.map(
				(l) =>
					`${l.name} [${l.set} #${l.collector_number}] (${l.language}) ${l.scryfall_id}`,
			),
			"re-run with the scryfall_id",
		);
	}
	throw gateError(
		"G1",
		`no ${noun} line with scryfall_id or name "${key}"`,
		`run "${noun} list --format jsonl" and key off scryfall_id`,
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

/** A schema + static-lifecycle check on the candidate, before file gates. */
function checkCandidateSchema(line, index, file) {
	const [first] = validateLine(line, { file, index });
	if (first) throw gateError(first.gate, first.message);
}

// ---------------------------------------------------------------------------
// The gate pipeline + atomic write

/**
 * Re-validate the full resulting ledger through schema.mjs's gates, then
 * write every file whose text changed to a temp file in the same directory
 * and rename it over the target. Both temps are written before either
 * rename, so an install — the one command that rewrites two files — moves
 * both or neither. On any gate failure the files on disk are untouched and
 * nothing partial is written.
 */
async function gateAndWrite({ ledgerDir, ledger, imagesDir, cube, pending }) {
	const cubeText = serializeLedger(cube);
	const pendingText = serializeLedger(pending);
	const violations = [
		...checkSingleton(cube, "cube.jsonl"),
		...checkSingleton(pending, "pending.jsonl"),
		...validateLedger({
			cube,
			pending,
			setsCache: ledger.setsCache,
			imagesDir,
			cubeText,
			pendingText,
		}),
	];
	if (violations.length > 0) {
		const v = violations[0];
		throw gateError(v.gate, v.message);
	}
	const writes = [];
	if (cubeText !== ledger.cubeText)
		writes.push(["cube.jsonl", ".cube.jsonl.tmp", cubeText]);
	if (pendingText !== ledger.pendingText)
		writes.push(["pending.jsonl", ".pending.jsonl.tmp", pendingText]);
	for (const [, tmpName, text] of writes)
		await writeFile(join(ledgerDir, tmpName), text);
	for (const [name, tmpName] of writes)
		await rename(join(ledgerDir, tmpName), join(ledgerDir, name));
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

/**
 * The commit message to paste (workflow.md § Commit format): subject with
 * the printing, structured trailers. Reject adds the reason to the subject
 * and as a Reason: trailer.
 */
function commitMessage(action, line, { includeOwner = false, reason } = {}) {
	const subject = `ledger(${action}): ${line.name} [${line.set} #${line.collector_number}]`;
	const trailers = [`Id: ${line.scryfall_id}`];
	if (includeOwner && line.owner !== undefined)
		trailers.push(`Owner: ${line.owner}`);
	if (reason !== undefined) trailers.push(`Reason: ${reason}`);
	const head = reason !== undefined ? `${subject}; ${reason}` : subject;
	return `${head}\n\n${trailers.join("\n")}\n`;
}

// ---------------------------------------------------------------------------
// Commands

async function runAdd(
	{ argv, ledgerDir, imagesDir, client, ledger, out },
	target,
) {
	const { values, positionals } = parseArgv(argv, target.spec);
	const name = positionals[1];
	if (name === undefined)
		throw usageError(`${target.noun} add needs a card name`, USAGE);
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
	if (target.defaultUncertain && !values.verified) line.uncertain = true;
	const lines = ledger[target.lines];
	checkCandidateSchema(line, lines.length + 1, target.file);
	if (lines.some((l) => l.scryfall_id === line.scryfall_id))
		throw gateError(
			"G4",
			`duplicate scryfall_id ${line.scryfall_id} — ${line.name} is already in ${target.file}`,
			target.dupHint,
		);

	await gateAndWrite({
		ledgerDir,
		imagesDir,
		ledger,
		cube: target.lines === "cube" ? [...lines, line] : ledger.cube,
		pending: target.lines === "pending" ? [...lines, line] : ledger.pending,
	});
	printDiff(out, undefined, line);
	out(`\n${commitMessage(target.action, line, { includeOwner: true })}`);
	return 0;
}

async function runEdit(
	{ argv, ledgerDir, imagesDir, client, ledger, out },
	target,
) {
	const { values, positionals } = parseArgv(argv, target.spec);
	const key = positionals[1];
	if (key === undefined)
		throw usageError(`${target.noun} edit needs a scryfall_id or name`, USAGE);
	checkPrintingPair(values);
	checkLangFlag(values.lang);

	const lines = ledger[target.lines];
	const existing = resolveLedgerLine(lines, target.noun, key);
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
	checkCandidateSchema(line, lines.indexOf(existing) + 1, target.file);

	// The old line is replaced — including when a printing edit changes
	// scryfall_id. The new id must not collide with another line (G4).
	if (lines.some((l) => l.scryfall_id === line.scryfall_id && l !== existing))
		throw gateError(
			"G4",
			`duplicate scryfall_id ${line.scryfall_id} — another ${target.noun} line already has it`,
		);

	const updated = lines.map((l) => (l === existing ? line : l));
	if (serializeLedger(updated) === serializeLedger(lines)) {
		out("no changes\n");
		return 0;
	}
	await gateAndWrite({
		ledgerDir,
		imagesDir,
		ledger,
		cube: target.lines === "cube" ? updated : ledger.cube,
		pending: target.lines === "pending" ? updated : ledger.pending,
	});
	printDiff(out, existing, line);
	const ownerChanged =
		flags.owner !== undefined && flags.owner !== existing.owner;
	out(
		`\n${commitMessage(target.action, line, { includeOwner: ownerChanged })}`,
	);
	return 0;
}

async function runRemove({ argv, ledgerDir, imagesDir, ledger, out }) {
	const { values, positionals } = parseArgv(argv, optionSpec.remove);
	const key = positionals[1];
	if (key === undefined)
		throw usageError("cube remove needs a scryfall_id or name", USAGE);
	const existing = resolveLedgerLine(ledger.cube, "cube", key);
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
		ledger,
		cube,
		pending: ledger.pending,
	});
	printDiff(out, existing, undefined);
	out(`\n${commitMessage("remove", existing, { includeOwner: false })}`);
	return 0;
}

// ---------------------------------------------------------------------------
// Pending lifecycle — verify, reject, install (workflow.md § Card lifecycle)

/**
 * pending verify — G1 at the moment of truth: re-resolve the recorded
 * set/collector/lang one more time, then clear the uncertain flag. An
 * already-verified line is a no-op success (idempotent), so a repeated
 * verify touches neither the network nor the file.
 */
async function runPendingVerify({
	argv,
	ledgerDir,
	imagesDir,
	client,
	ledger,
	out,
}) {
	const { positionals } = parseArgv(argv, optionSpec["pending-verify"]);
	const key = positionals[1];
	if (key === undefined)
		throw usageError("pending verify needs a scryfall_id or name", USAGE);
	const lines = ledger.pending;
	const existing = resolveLedgerLine(lines, "pending", key);
	if (existing.uncertain !== true) {
		out(
			`already verified: ${existing.name} [${existing.set} #${existing.collector_number}]\n`,
		);
		return 0;
	}

	const card = await resolvePrinting(client, {
		set: existing.set,
		collectorNumber: existing.collector_number,
		lang: existing.language,
	});
	const line = buildCandidateLine({
		card,
		flags: {},
		existing,
		setsCache: ledger.setsCache,
		proxyStyle: undefined,
	});
	delete line.uncertain; // the verified state — the flag is simply absent
	checkCandidateSchema(line, lines.indexOf(existing) + 1, "pending.jsonl");
	if (lines.some((l) => l.scryfall_id === line.scryfall_id && l !== existing))
		throw gateError(
			"G4",
			`duplicate scryfall_id ${line.scryfall_id} — another pending line already has it`,
		);

	const pending = lines.map((l) => (l === existing ? line : l));
	await gateAndWrite({
		ledgerDir,
		imagesDir,
		ledger,
		cube: ledger.cube,
		pending,
	});
	printDiff(out, existing, line);
	out(`\n${commitMessage("pending-verify", line)}`);
	return 0;
}

/**
 * pending reject — the card failed inspection. Removes the pending line;
 * --reason is mandatory and its story lives in the commit message. Only
 * pending lines resolve here (G5): a cube-only key finds no pending line.
 */
async function runPendingReject({ argv, ledgerDir, imagesDir, ledger, out }) {
	const { values, positionals } = parseArgv(argv, optionSpec["pending-reject"]);
	const key = positionals[1];
	if (key === undefined)
		throw usageError("pending reject needs a scryfall_id or name", USAGE);
	if (values.reason === undefined || values.reason.trim() === "")
		throw usageError(
			"pending reject requires --reason (the story lives in the commit)",
			"pass --reason TEXT — it is printed as the commit's Reason: trailer",
		);
	const existing = resolveLedgerLine(ledger.pending, "pending", key);
	const pending = ledger.pending.filter((l) => l !== existing);
	await gateAndWrite({
		ledgerDir,
		imagesDir,
		ledger,
		cube: ledger.cube,
		pending,
	});
	printDiff(out, existing, undefined);
	out(
		`\n${commitMessage("pending-reject", existing, { reason: values.reason })}`,
	);
	return 0;
}

/**
 * pending install — the card physically enters the cube. One transaction
 * rewrites both files: over a proxy placeholder holding the same id, the
 * placeholder is replaced with the pending line as last edited (the
 * upgrade swap — only an owner the pending line does not carry falls back
 * to the placeholder's); without one the line inserts fresh in
 * deterministic order. Uncertain lines refuse without --force (G5), and so
 * does a cube line already holding the id as authentic — the legal upgrade
 * state is placeholder + pending twin, not authentic + twin.
 */
async function runPendingInstall({ argv, ledgerDir, imagesDir, ledger, out }) {
	const { values, positionals } = parseArgv(
		argv,
		optionSpec["pending-install"],
	);
	const key = positionals[1];
	if (key === undefined)
		throw usageError("pending install needs a scryfall_id or name", USAGE);
	const existing = resolveLedgerLine(ledger.pending, "pending", key);
	if (existing.uncertain === true && !values.force)
		throw gateError(
			"G5",
			`refusing to install ${existing.name} — the pending line is still uncertain`,
			"check the physical card and run pending verify, or pass --force to install anyway",
		);
	const placeholder = ledger.cube.find(
		(l) => l.scryfall_id === existing.scryfall_id,
	);
	if (placeholder !== undefined && placeholder.status !== "proxy")
		throw gateError(
			"G5",
			`${existing.name} is already in cube.jsonl as authentic — nothing to install`,
			"edit the cube line instead, or reject the pending twin",
		);

	const line = defined({
		...existing,
		owner: existing.owner ?? placeholder?.owner,
	});
	const cube =
		placeholder !== undefined
			? ledger.cube.map((l) => (l === placeholder ? line : l))
			: [...ledger.cube, line];
	const pending = ledger.pending.filter((l) => l !== existing);
	await gateAndWrite({ ledgerDir, imagesDir, ledger, cube, pending });
	printDiff(out, placeholder, line);
	out(`\n${commitMessage("pending-install", line, { includeOwner: true })}`);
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

async function runList({ argv, ledger, out }, target) {
	const { values } = parseArgv(
		argv,
		target === "pending" ? optionSpec["pending-list"] : optionSpec.list,
	);
	const format = values.format;
	if (!["table", "count", "jsonl"].includes(format))
		throw usageError(
			`--format takes table, count, or jsonl — got ${format}`,
			USAGE,
		);

	let cards = ledger[target];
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

/** command name → runner over the loaded ledger (the dispatch table). */
const COMMAND_RUNNERS = {
	add: (o) => runAdd(o, ADD_TARGETS.cube),
	edit: (o) => runEdit(o, EDIT_TARGETS.cube),
	remove: runRemove,
	list: (o) => runList(o, "cube"),
	"pending-add": (o) => runAdd(o, ADD_TARGETS.pending),
	"pending-edit": (o) => runEdit(o, EDIT_TARGETS.pending),
	"pending-verify": runPendingVerify,
	"pending-reject": runPendingReject,
	"pending-install": runPendingInstall,
	"pending-list": (o) => runList(o, "pending"),
};

const PENDING_COMMANDS = ["add", "edit", "verify", "reject", "install", "list"];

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
	let command = argv[0];
	let rest = argv.slice(1);
	if (command === "pending") {
		const [action, ...pendingArgs] = rest;
		if (!PENDING_COMMANDS.includes(action))
			return fail(
				opts,
				usageError(
					`unknown pending command "${action ?? ""}"`,
					`pending commands: ${PENDING_COMMANDS.join(" ")}`,
				),
			);
		command = `pending-${action}`;
		rest = pendingArgs;
	}
	const runner = COMMAND_RUNNERS[command];
	if (runner === undefined)
		return fail(opts, usageError(`unknown command "${command}"`, USAGE));
	try {
		const ledger = await loadLedgerDir(ledgerDir);
		return await runner({
			argv: [command, ...rest],
			ledgerDir,
			imagesDir,
			client,
			ledger,
			out,
			err,
		});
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
