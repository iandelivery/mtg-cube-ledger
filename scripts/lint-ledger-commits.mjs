#!/usr/bin/env node
// Ledger commit-format linter (docs/workflow.md § Linter). Two modes:
//
//   node scripts/lint-ledger-commits.mjs --message <file> [--staged]
//       Single-message mode for the commit-msg hook; the message may also
//       arrive on stdin. Subjects not starting with "ledger(" pass — the
//       conventional-commit lint owns those, and merges never name cards.
//       With --staged the staged ledger diff is diff-paired against the
//       message too, so a folded batch is rejected before the commit
//       exists (an empty index — e.g. a message-only amend — skips the
//       pairing, CI still sees the committed result).
//   node scripts/lint-ledger-commits.mjs --range <git-range>
//       CI mode: validates every non-merge commit whose diff touches
//       ledger/*.jsonl — message format plus diff pairing. This backstop
//       also catches squash-merged ledger PRs, whose subjects are not
//       ledger commits. An empty range (pushes to main after the fetch)
//       passes.
//
// One commit per card (docs/ledger-operations.md § Commit messages) is
// enforced by two rules on top of the format grammar:
//   [card-trailers]  Card: trailers are only valid on import;
//   [diff-pairing]   the commit's data-line diff must pair 1:1 with the
//                    cards the message names (one line per card action,
//                    import lines covered by Card: + Count:, audit and
//                    update-sets barred from data lines).
//
// Prints `error [<rule>] <detail>` per violation and exits 1.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parseCommitMessage } from "./lib/commits.mjs";

const DATA_FILES = ["ledger/cube.jsonl", "ledger/pending.jsonl"];
const DIFF_LABELS = {
	cubeIn: "cube additions",
	cubeOut: "cube removals",
	penIn: "pending additions",
	penOut: "pending removals",
};

/** Allowed changed-line counts per card-acting action; the counted pool
 * (single added or removed line) is the one the message must name. */
const SHAPES = {
	add: { cubeIn: 1, cubeOut: 0, penIn: 0, penOut: 0, taken: "cubeIn" },
	edit: { cubeIn: 1, cubeOut: 1, penIn: 0, penOut: 0, taken: "cubeIn" },
	remove: { cubeIn: 0, cubeOut: 1, penIn: 0, penOut: 0, taken: "cubeOut" },
	"pending-add": { cubeIn: 0, cubeOut: 0, penIn: 1, penOut: 0, taken: "penIn" },
	"pending-edit": {
		cubeIn: 0,
		cubeOut: 0,
		penIn: 1,
		penOut: 1,
		taken: "penIn",
	},
	"pending-verify": {
		cubeIn: 0,
		cubeOut: 0,
		penIn: 1,
		penOut: 1,
		taken: "penIn",
	},
	"pending-reject": {
		cubeIn: 0,
		cubeOut: 0,
		penIn: 0,
		penOut: 1,
		taken: "penOut",
	},
};

function main() {
	const { values } = parseArgs({
		options: {
			message: { type: "string" },
			range: { type: "string" },
			staged: { type: "boolean" },
		},
	});
	if (values.range !== undefined) return lintRange(values.range);
	return lintMessageFile(values.message, values.staged === true);
}

/** Message-grammar check shared by both modes: parse errors, plus the
 * card-trailer side of one-commit-per-card. */
function checkMessage(parsed) {
	if (parsed.error !== undefined) return parsed.error;
	const cards = parsed.trailers.cards ?? [];
	if (cards.length > 0 && parsed.action !== "import")
		return [
			{
				rule: "card-trailers",
				message: `Card: trailers are only valid on import — run one command per card (${cards.length} trailers on ${parsed.action})`,
			},
		];
	return [];
}

/** Single-message mode: --message <file>, or the message on stdin. */
function lintMessageFile(path, staged) {
	const text = path !== undefined ? readFileSync(path, "utf8") : readStdin();
	const subject = text.split("\n", 1)[0];
	if (!subject.startsWith("ledger(")) return; // not a ledger commit
	const parsed = parseCommitMessage(text);
	const problems = checkMessage(parsed);
	if (problems.length === 0 && staged) {
		const diff = stagedDiff();
		// An empty index means nothing new is being committed (message-only
		// amend); pairing against zero lines would just be noise.
		if (diff !== null && diff.text.trim() !== "")
			problems.push(...pairDiff(parsed, diff));
	}
	if (problems.length > 0) {
		printErrors(problems);
		process.exitCode = 1;
	}
}

function readStdin() {
	if (process.stdin.isTTY)
		throw new Error(
			"pass --message <file> or --range <git-range>, or pipe a message on stdin",
		);
	return readFileSync(0, "utf8");
}

/** Range mode: every non-merge commit touching ledger/*.jsonl. */
function lintRange(range) {
	// %x00 separators keep subjects and bodies with newlines intact: each
	// record opens with %x00, so the fields after the leading empty chunk
	// always split into exact groups of four.
	const logOut = git(["log", "--format=%x00%H%x00%P%x00%s%x00%b", range]);
	if (logOut === null) return;
	const fields = logOut.split("\0").slice(1);
	const commits = [];
	for (let i = 0; i + 3 < fields.length; i += 4)
		commits.push({
			sha: fields[i].trim(),
			parents: fields[i + 1].trim(),
			subject: fields[i + 2].trim(),
			body: fields[i + 3].trim(),
		});

	const touchOut = git([
		"log",
		// %x00 opens each commit's record, so the sha is always the first
		// line of its chunk; --name-only appends the file names after it.
		"--format=%x00%H",
		"--name-only",
		range,
		"--",
		"ledger/*.jsonl",
	]);
	if (touchOut === null) return;
	const touching = new Set();
	for (const chunk of touchOut.split("\0")) {
		const sha = chunk.split("\n", 1)[0].trim();
		if (sha !== "") touching.add(sha);
	}

	for (const commit of commits) {
		if (!touching.has(commit.sha)) continue;
		// Merge commits carry no message of their own; the individual
		// commits they bring in are validated instead.
		if (commit.parents.split(" ").filter(Boolean).length >= 2) continue;
		const message =
			commit.body === "" ? commit.subject : `${commit.subject}\n${commit.body}`;
		const parsed = parseCommitMessage(message);
		const problems = checkMessage(parsed);
		if (problems.length === 0) {
			const showOut = git([
				"show",
				"--unified=0",
				"--format=",
				commit.sha,
				"--",
				...DATA_FILES,
			]);
			if (showOut === null) continue;
			problems.push(...pairDiff(parsed, parseDiffText(showOut)));
		}
		if (problems.length > 0) {
			printErrors(problems, ` (commit ${commit.sha} "${commit.subject}")`);
			process.exitCode = 1;
		}
	}
}

/** Staged ledger diff for the hook's --staged mode. */
function stagedDiff() {
	const text = git(["diff", "--cached", "--unified=0", "--", ...DATA_FILES]);
	return text === null ? null : { text, ...parseDiffText(text) };
}

/** Parse a unified diff of the JSONL data files into added/removed line
 * objects per file. Lines that do not parse as JSON are reported — a
 * canonical ledger file is one JSON object per line. */
function parseDiffText(text) {
	const files = {};
	for (const f of DATA_FILES) files[f] = { added: [], removed: [] };
	const bad = [];
	let inDiff = false;
	let file = null;
	for (const line of text.split("\n")) {
		if (line.startsWith("diff --git")) {
			inDiff = true;
			file = null;
			continue;
		}
		if (!inDiff) continue; // commit header / message of `git show`
		if (line.startsWith("+++ b/")) {
			file = files[line.slice(6).trim()] ?? null;
			continue;
		}
		if (file === null || line === "") continue;
		if (line.startsWith("@@") || line.startsWith("--- ")) continue;
		if (line.startsWith("+") || line.startsWith("-")) {
			const parsed = tryParseLine(line.slice(1));
			if (parsed.ok)
				file[line.startsWith("+") ? "added" : "removed"].push(parsed.value);
			else bad.push(parsed.error);
		}
	}
	return { files, bad };
}

function tryParseLine(text) {
	try {
		const value = JSON.parse(text);
		if (typeof value === "object" && value !== null) return { ok: true, value };
	} catch {
		// fall through to the failure below
	}
	return {
		ok: false,
		error: `unparseable ledger line in diff: ${text.slice(0, 60)}`,
	};
}

/** One-commit-per-card: the commit's changed data lines must pair 1:1 with
 * the cards its message names. */
function pairDiff(parsed, { files, bad }) {
	const errors = bad.map((message) => ({ rule: "diff-pairing", message }));
	const cube = files["ledger/cube.jsonl"];
	const pending = files["ledger/pending.jsonl"];

	if (parsed.action === "audit" || parsed.action === "update-sets") {
		if (
			cube.added.length +
				cube.removed.length +
				pending.added.length +
				pending.removed.length >
			0
		)
			errors.push({
				rule: "diff-pairing",
				message: `${parsed.action} commits must not touch ledger/*.jsonl data lines`,
			});
		return errors;
	}
	if (parsed.action === "import")
		return pairImport(parsed, cube, pending, errors);

	const line = shapeFor(parsed, cube, pending, errors);
	if (line !== null) checkIdentity(line, parsed, errors);
	return errors;
}

function shapeFor(parsed, cube, pending, errors) {
	const { action } = parsed;
	const id = parsed.trailers.id;
	const got = {
		cubeIn: cube.added.length,
		cubeOut: cube.removed.length,
		penIn: pending.added.length,
		penOut: pending.removed.length,
	};
	const fail = (key, wanted) => {
		errors.push({
			rule: "diff-pairing",
			message: `${action} must change ${DIFF_LABELS[key]} by exactly ${wanted}, got ${got[key]}`,
		});
	};

	if (action === "pending-install") {
		// Fresh insert or the proxy→authentic swap: always one pending
		// removal, the cube side always gains the installed printing, and
		// a swap removes the single placeholder it replaces.
		if (got.penOut !== 1) fail("penOut", 1);
		if (got.penIn !== 0) fail("penIn", 0);
		if (got.cubeIn !== 1) fail("cubeIn", 1);
		if (got.cubeOut > 1) fail("cubeOut", "0-1");
		if (
			got.penOut === 1 &&
			id !== undefined &&
			pending.removed[0].scryfall_id !== id
		)
			errors.push({
				rule: "diff-pairing",
				message: `removed pending line ${pending.removed[0].scryfall_id} is not the installed card ${id}`,
			});
		return got.cubeIn === 1 ? cube.added[0] : null;
	}

	const shape = SHAPES[action];
	if (shape === undefined) return null;
	for (const key of ["cubeIn", "cubeOut", "penIn", "penOut"]) {
		if (got[key] !== shape[key]) {
			fail(key, shape[key]);
			return null;
		}
	}
	const pools = {
		cubeIn: cube.added,
		cubeOut: cube.removed,
		penIn: pending.added,
		penOut: pending.removed,
	};
	return pools[shape.taken][0] ?? null;
}

/** The written line must be the card the message names: scryfall_id equals
 * Id:, and name/set/collector equal the subject card's printing. */
function checkIdentity(line, parsed, errors) {
	const id = parsed.trailers.id;
	if (id !== undefined && line.scryfall_id !== id)
		errors.push({
			rule: "diff-pairing",
			message: `diff line scryfall_id ${line.scryfall_id} does not match Id: ${id}`,
		});
	const card = parsed.card;
	if (card !== null) {
		const matches =
			line.name === card.name &&
			line.set === card.set &&
			String(line.collector_number) === String(card.collectorNumber);
		if (!matches)
			errors.push({
				rule: "diff-pairing",
				message: `diff line ${line.name} [${line.set} #${line.collector_number}] does not match subject card ${card.name} [${card.set} #${card.collectorNumber}]`,
			});
	}
}

function pairImport(parsed, cube, pending, errors) {
	const cards = parsed.trailers.cards ?? [];
	const lines = cube.added;
	if (
		cube.removed.length > 0 ||
		pending.added.length > 0 ||
		pending.removed.length > 0
	)
		errors.push({
			rule: "diff-pairing",
			message: "import must only add cube lines",
		});
	if (lines.length !== cards.length)
		errors.push({
			rule: "diff-pairing",
			message: `import adds ${lines.length} cube line(s) for ${cards.length} Card: trailer(s)`,
		});
	if (
		parsed.trailers.count !== undefined &&
		parsed.trailers.count !== lines.length
	)
		errors.push({
			rule: "diff-pairing",
			message: `Count: ${parsed.trailers.count} does not match the ${lines.length} added cube line(s)`,
		});
	const remaining = [...cards];
	for (const line of lines) {
		const index = remaining.findIndex(
			(c) =>
				c.name === line.name &&
				c.set === line.set &&
				String(c.collectorNumber) === String(line.collector_number),
		);
		if (index === -1)
			errors.push({
				rule: "diff-pairing",
				message: `added cube line ${line.name} [${line.set} #${line.collector_number}] is not named by any Card: trailer`,
			});
		else remaining.splice(index, 1);
	}
	for (const c of remaining)
		errors.push({
			rule: "diff-pairing",
			message: `Card: trailer ${c.name} [${c.set} #${c.collectorNumber}] has no matching added cube line`,
		});
	return errors;
}

/** Run one read-only git command, naming it in the error on failure. */
function git(args) {
	const res = spawnSync("git", args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	if (res.error || res.status !== 0) {
		const detail = (res.stderr || res.error?.message || "").trim();
		console.error(`error [range] git ${args[0]} failed: ${detail}`);
		process.exitCode = 1;
		return null;
	}
	return res.stdout;
}

function printErrors(issues, context = "") {
	for (const issue of issues)
		console.error(`error [${issue.rule}] ${issue.message}${context}`);
}

try {
	main();
} catch (err) {
	console.error(`error [usage] ${err.message}`);
	process.exitCode = 1;
}
