#!/usr/bin/env node
// Ledger commit-format linter (docs/workflow.md § Linter). Two modes:
//
//   node scripts/lint-ledger-commits.mjs --message <file>
//       Single-message mode for the commit-msg hook; the message may also
//       arrive on stdin. Subjects not starting with "ledger(" pass — the
//       conventional-commit lint owns those, and merges never name cards.
//   node scripts/lint-ledger-commits.mjs --range <git-range>
//       CI mode: validates every non-merge commit whose diff touches
//       ledger/*.jsonl in the range. This backstop also catches squash-
//       merged ledger PRs, whose subjects are not ledger commits. An empty
//       range (pushes to main after the fetch) passes.
//
// Prints `error [<rule>] <detail>` per violation and exits 1.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parseCommitMessage } from "./lib/commits.mjs";

function main() {
	const { values } = parseArgs({
		options: {
			message: { type: "string" },
			range: { type: "string" },
		},
	});
	if (values.range !== undefined) return lintRange(values.range);
	return lintMessageFile(values.message);
}

/** Single-message mode: --message <file>, or the message on stdin. */
function lintMessageFile(path) {
	const text = path !== undefined ? readFileSync(path, "utf8") : readStdin();
	const subject = text.split("\n", 1)[0];
	if (!subject.startsWith("ledger(")) return; // not a ledger commit
	const parsed = parseCommitMessage(text);
	if (parsed.error !== undefined) {
		printErrors(parsed.error);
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
		if (parsed.error === undefined) continue;
		printErrors(parsed.error, ` (commit ${commit.sha} "${commit.subject}")`);
		process.exitCode = 1;
	}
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
