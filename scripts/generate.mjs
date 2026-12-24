// Generates src/data/*.json from the ledger files. Run directly:
//   node scripts/generate.mjs
// The app build-time imports the output; page and data deploy as one artifact.
// Slices ledger/sets.json to the codes the ledger actually uses so the
// bundle stays lean, and derives the change record (src/data/history.json)
// from the git history of the ledger files (docs/workflow.md § History page).
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCommitMessage } from "./lib/commits.mjs";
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

/** The files whose git history is the change record. */
const LEDGER_FILES = ["ledger/cube.jsonl", "ledger/pending.jsonl"];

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

export function emit({ cube, pending, sets, history }, outDir) {
	const write = (name, value) => {
		writeFileSync(join(outDir, name), `${JSON.stringify(value, null, 2)}\n`);
	};
	mkdirSync(outDir, { recursive: true });
	write("cube.json", cube);
	write("pending.json", pending);
	write("sets.json", sets);
	write("meta.json", { title: TITLE });
	write("history.json", history);
}

// ---------------------------------------------------------------------------
// History (docs/workflow.md § History page)

/** One read-only git command in the repo, naming it in the error on failure. */
function git(args, repoDir) {
	const res = spawnSync("git", args, {
		cwd: repoDir,
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	if (res.error || res.status !== 0) {
		const detail = (res.stderr || res.error?.message || "").trim();
		throw new Error(`git ${args[0]} failed: ${detail}`);
	}
	return res.stdout;
}

function defaultIsShallow(repoDir) {
	return (
		git(["rev-parse", "--is-shallow-repository"], repoDir).trim() === "true"
	);
}

/** Subject + body exactly as the linter reassembles them. */
const messageOf = (c) =>
	c.body === "" ? c.subject : `${c.subject}\n${c.body}`;

/** The scryfall_id a +/- diff line carries, or undefined for anything else. */
function lineId(line) {
	try {
		const id = JSON.parse(line)?.scryfall_id;
		return typeof id === "string" ? id : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The +/- ledger lines in one commit's diff: counts for the legacy
 * summary, and the ids they carry — a legacy commit's only id evidence,
 * and the bulk-commit coverage behind the completeness invariant.
 */
function diffStats(repoDir, sha) {
	let added = 0;
	let removed = 0;
	const ids = [];
	const out = git(["show", "--format=", sha, "--", ...LEDGER_FILES], repoDir);
	for (const line of out.split("\n")) {
		if (line.startsWith("+++") || line.startsWith("---")) continue;
		if (line.startsWith("+")) {
			added += 1;
			const id = lineId(line.slice(1));
			if (id !== undefined) ids.push(id);
		} else if (line.startsWith("-")) {
			removed += 1;
			const id = lineId(line.slice(1));
			if (id !== undefined) ids.push(id);
		}
	}
	return { added, removed, ids };
}

/**
 * The change record from the git history of the ledger files, parsed with
 * the shared commit grammar (scripts/lib/commits.mjs — the linter and this
 * generator cannot drift). Era rule: every commit before the first that
 * parses cleanly as a ledger(...) message predates the format and is
 * summarized, not parsed (action "legacy", cards null, a +/- card count
 * from its diff). Commits from there on MUST parse cleanly or the build
 * fails — the squash-merge backstop. The completeness invariant ties every
 * scryfall_id in the current ledger files to at least one post-era
 * trailer/diff or legacy diff, so a dropped or misparsed commit can never
 * ship a partial record. Shallow clones are refused: truncated history
 * would ship a partial record silently.
 *
 * Returns { data, errors }; data is the src/data/history.json payload,
 * errors is a list of { rule, message, sha? } records for the caller to
 * print as `error [<rule>] <detail> (commit <sha>)` and abort on.
 * Seams (repoDir, isShallow) exist for tests.
 */
export function buildHistory({
	cubeLines,
	pendingLines,
	repoDir = ROOT,
	isShallow = defaultIsShallow,
	now = () => new Date(),
}) {
	if (isShallow(repoDir))
		return {
			data: null,
			errors: [
				{
					rule: "shallow",
					message:
						"refusing to build history from a shallow clone — fetch the full history first (CI checkout: fetch-depth: 0)",
				},
			],
		};

	// NUL-delimited log over everything + a touching-set pass over the
	// ledger files, mirroring lint-ledger-commits.mjs. Each record opens
	// with %x00, so the fields after the leading empty chunk always split
	// into exact groups.
	const fields = git(
		["log", "--format=%x00%H%x00%h%x00%P%x00%aI%x00%s%x00%b"],
		repoDir,
	)
		.split("\0")
		.slice(1);
	const commits = [];
	for (let i = 0; i + 5 < fields.length; i += 6)
		commits.push({
			sha: fields[i].trim(),
			shortSha: fields[i + 1].trim(),
			parents: fields[i + 2].trim(),
			date: fields[i + 3].trim(),
			subject: fields[i + 4].trim(),
			body: fields[i + 5].trim(),
		});
	const touching = new Set();
	const touchOut = git(
		["log", "--format=%x00%H", "--name-only", "--", ...LEDGER_FILES],
		repoDir,
	);
	for (const chunk of touchOut.split("\0")) {
		const sha = chunk.split("\n", 1)[0].trim();
		if (sha !== "") touching.add(sha);
	}
	// Merge commits carry no message of their own; the individual commits
	// they bring in are recorded instead.
	const ledgerCommits = commits.filter(
		(c) =>
			touching.has(c.sha) && c.parents.split(" ").filter(Boolean).length < 2,
	);

	// Era rule, on the newest-first list: findLastIndex lands on the oldest
	// clean parse — the era boundary — so the boundary commit and everything
	// newer (the first boundary+1 entries) are post-era.
	const boundary = ledgerCommits.findLastIndex(
		(c) => parseCommitMessage(messageOf(c)).error === undefined,
	);
	const postCount = boundary === -1 ? 0 : boundary + 1;

	const entries = [];
	const errors = [];
	const covered = new Set();
	for (const [i, c] of ledgerCommits.entries()) {
		const stats = diffStats(repoDir, c.sha);
		for (const id of stats.ids) covered.add(id);
		const parsed = parseCommitMessage(messageOf(c));
		if (i >= postCount) {
			// Legacy era: one grouped entry per commit — date, subject, and
			// a +/- card count from the diff. Trailer parsing is not applied.
			const parts = [];
			if (stats.added > 0) parts.push(`+${stats.added} cards`);
			if (stats.removed > 0) parts.push(`-${stats.removed} cards`);
			entries.push({
				sha: c.shortSha,
				date: c.date,
				action: "legacy",
				cards: null,
				summary: parts.join(" / "),
				subject: c.subject,
			});
			continue;
		}
		if (parsed.error !== undefined) {
			for (const issue of parsed.error)
				errors.push({ rule: issue.rule, message: issue.message, sha: c.sha });
			continue;
		}
		if (parsed.trailers.id !== undefined) covered.add(parsed.trailers.id);
		const { owner, reason } = parsed.trailers;
		entries.push({
			sha: c.shortSha,
			date: c.date,
			action: parsed.action,
			cards: parsed.card ? [parsed.card] : (parsed.trailers.cards ?? []),
			...(owner !== undefined ? { owner } : {}),
			...(reason !== undefined ? { reason } : {}),
			summary: parsed.summary ?? "",
			subject: c.subject,
		});
	}

	const uncovered = [
		...new Set([...cubeLines, ...pendingLines].map((l) => l.scryfall_id)),
	].filter((id) => !covered.has(id));
	if (uncovered.length > 0)
		errors.push({
			rule: "completeness",
			message: `ledger ids with no covering history entry: ${uncovered.join(", ")}`,
		});

	return { data: { generatedAt: now().toISOString(), entries }, errors };
}

const isMain =
	process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
	const cubeLines = parseJsonl(
		readFileSync(join(LEDGER, "cube.jsonl"), "utf8"),
		"cube.jsonl",
	);
	const pendingLines = parseJsonl(
		readFileSync(join(LEDGER, "pending.jsonl"), "utf8"),
		"pending.jsonl",
	);
	const out = generate({
		cubeLines,
		pendingLines,
		setsCache: JSON.parse(readFileSync(join(LEDGER, "sets.json"), "utf8")),
	});
	const history = buildHistory({ cubeLines, pendingLines });
	if (history.errors.length > 0) {
		for (const e of history.errors)
			console.error(
				`error [${e.rule}] ${e.message}${e.sha === undefined ? "" : ` (commit ${e.sha})`}`,
			);
		process.exitCode = 1;
	} else {
		emit({ ...out, history: history.data }, join(ROOT, "src", "data"));
		console.log(
			`src/data: ${out.cube.length} cube, ${out.pending.length} pending, ${Object.keys(out.sets).length} sets, ${history.data.entries.length} history entries`,
		);
	}
}
