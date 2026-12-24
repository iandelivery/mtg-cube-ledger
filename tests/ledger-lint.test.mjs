// One-commit-per-card guard tests: the linter's card-trailer rule, the
// range-mode diff pairing CI runs, and the hook's --staged mode. Each
// diff test builds a throwaway git repo with ledger/*.jsonl commits and
// runs scripts/lint-ledger-commits.mjs inside it.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const LINT = fileURLToPath(
	new URL("../scripts/lint-ledger-commits.mjs", import.meta.url),
);
const root = mkdtempSync(join(tmpdir(), "ledger-lint-"));
const repos = [];

afterAll(() => {
	for (const dir of repos) rmSync(dir, { recursive: true, force: true });
});

/** A canonical ledger data line (sorted keys, one JSON object). */
const line = (id, name, set, cn) =>
	JSON.stringify({ scryfall_id: id, name, set, collector_number: cn });

const BOLT = line("id-bolt", "Lightning Bolt", "m10", "146");
const ZURAN = line("id-zuran", "Zuran Orb", "2ed", "281");
const ARCHON = line("id-archon", "Archon of Cruelty", "mh2", "75");
const BEAR = line("id-bear", "Grizzled Bear", "dom", "45");

const addMessage = (name, set, cn, id) =>
	`ledger(add): ${name} [${set} #${cn}]\n\nId: ${id}\n`;

function initRepo(cubeText, pendingText = "") {
	const dir = mkdtempSync(join(root, "repo-"));
	repos.push(dir);
	mkdirSync(join(dir, "ledger"), { recursive: true });
	writeFileSync(join(dir, "ledger", "cube.jsonl"), cubeText);
	writeFileSync(join(dir, "ledger", "pending.jsonl"), pendingText);
	const run = (args) => {
		const res = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
		if (res.status !== 0)
			throw new Error(`git ${args.join(" ")} failed: ${res.stderr}`);
	};
	run(["init"]);
	run(["config", "user.email", "test@example.test"]);
	run(["config", "user.name", "Test"]);
	run(["add", "-A"]);
	run(["commit", "-q", "-m", "feat: base ledger"]);
	return dir;
}

function commit(dir, files, message) {
	for (const [name, text] of Object.entries(files))
		writeFileSync(join(dir, "ledger", name), text);
	spawnSync("git", ["add", "-A"], { cwd: dir, encoding: "utf8" });
	return spawnSync("git", ["commit", "-q", "-m", message], {
		cwd: dir,
		encoding: "utf8",
	});
}

function lint(dir, args) {
	return spawnSync("node", [LINT, ...args], { cwd: dir, encoding: "utf8" });
}

function stagedLint(dir, stagedText, message) {
	if (stagedText !== null) {
		for (const [name, text] of Object.entries(stagedText))
			writeFileSync(join(dir, "ledger", name), text);
		spawnSync("git", ["add", "-A"], { cwd: dir, encoding: "utf8" });
	}
	const messagePath = join(dir, "commit-msg.txt");
	writeFileSync(messagePath, message);
	return lint(dir, ["--message", messagePath, "--staged"]);
}

describe("message mode", () => {
	it("rejects Card: trailers on a card action", () => {
		const message = `${addMessage("Lightning Bolt", "m10", "146", "id-bolt")}Card: Zuran Orb [2ed #281]\n`;
		const res = lint(process.cwd(), ["--message", writeMessage(message)]);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("[card-trailers]");
		expect(res.stderr).toContain("only valid on import");
	});

	it("accepts Card: trailers and Count: on import", () => {
		const message =
			"ledger(import): seeded; initial intake\n\nCount: 1\nCard: Lightning Bolt [m10 #146]\n";
		const res = lint(process.cwd(), ["--message", writeMessage(message)]);
		expect(res.status).toBe(0);
	});
});

let messageSeq = 0;
function writeMessage(text) {
	// The linter reads a path; park messages in the throwaway root.
	messageSeq += 1;
	const path = join(root, `msg-${messageSeq}.txt`);
	writeFileSync(path, text);
	return path;
}

describe("staged mode (hook)", () => {
	it("rejects a folded batch of two adds", () => {
		const dir = initRepo(`${BOLT}\n`);
		const res = stagedLint(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n${ARCHON}\n` },
			addMessage("Zuran Orb", "2ed", "281", "id-zuran"),
		);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("[diff-pairing]");
		expect(res.stderr).toContain("by exactly 1, got 2");
	});

	it("accepts a single add that matches subject and Id", () => {
		const dir = initRepo(`${BOLT}\n`);
		const res = stagedLint(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n` },
			addMessage("Zuran Orb", "2ed", "281", "id-zuran"),
		);
		expect(res.status).toBe(0);
	});

	it("rejects an Id that does not match the staged line", () => {
		const dir = initRepo(`${BOLT}\n`);
		const res = stagedLint(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n` },
			addMessage("Zuran Orb", "2ed", "281", "id-bolt"),
		);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("does not match Id:");
	});

	it("rejects a subject card that does not match the staged line", () => {
		const dir = initRepo(`${BOLT}\n`);
		const res = stagedLint(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n` },
			addMessage("Lightning Bolt", "m10", "146", "id-zuran"),
		);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("does not match subject card");
	});

	it("skips pairing on an empty index (message-only amend)", () => {
		const dir = initRepo(`${BOLT}\n`);
		const res = stagedLint(
			dir,
			null,
			addMessage("Zuran Orb", "2ed", "281", "id-zuran"),
		);
		expect(res.status).toBe(0);
	});
});

describe("range mode (CI)", () => {
	it("rejects a folded add commit", () => {
		const dir = initRepo(`${BOLT}\n`);
		commit(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n${ARCHON}\n` },
			addMessage("Zuran Orb", "2ed", "281", "id-zuran"),
		);
		const res = lint(dir, ["--range", "HEAD~1..HEAD"]);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("[diff-pairing]");
		expect(res.stderr).toContain("(commit ");
	});

	it("accepts one commit per card", () => {
		const dir = initRepo(`${BOLT}\n`);
		commit(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n` },
			addMessage("Zuran Orb", "2ed", "281", "id-zuran"),
		);
		commit(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n${ARCHON}\n` },
			addMessage("Archon of Cruelty", "mh2", "75", "id-archon"),
		);
		const res = lint(dir, ["--range", "HEAD~2..HEAD"]);
		expect(res.status).toBe(0);
	});

	it("accepts an import whose lines match Card: trailers and Count", () => {
		const dir = initRepo(`${BOLT}\n`);
		commit(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n${ARCHON}\n` },
			"ledger(import): grow; two cards\n\nCount: 2\nCard: Zuran Orb [2ed #281]\nCard: Archon of Cruelty [mh2 #75]\n",
		);
		const res = lint(dir, ["--range", "HEAD~1..HEAD"]);
		expect(res.status).toBe(0);
	});

	it("rejects an import whose Count disagrees with the diff", () => {
		const dir = initRepo(`${BOLT}\n`);
		commit(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n${ARCHON}\n` },
			"ledger(import): grow; two cards\n\nCount: 3\nCard: Zuran Orb [2ed #281]\nCard: Archon of Cruelty [mh2 #75]\n",
		);
		const res = lint(dir, ["--range", "HEAD~1..HEAD"]);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("Count: 3 does not match");
	});

	it("rejects an import line no trailer names", () => {
		const dir = initRepo(`${BOLT}\n`);
		commit(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n${ARCHON}\n${BEAR}\n` },
			"ledger(import): grow; two cards\n\nCount: 3\nCard: Zuran Orb [2ed #281]\nCard: Archon of Cruelty [mh2 #75]\n",
		);
		const res = lint(dir, ["--range", "HEAD~1..HEAD"]);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("is not named by any Card: trailer");
	});

	it("rejects audit commits that touch data lines", () => {
		const dir = initRepo(`${BOLT}\n`);
		commit(
			dir,
			{ "cube.jsonl": `${BOLT}\n${ZURAN}\n` },
			"ledger(audit): quarterly sweep\n",
		);
		const res = lint(dir, ["--range", "HEAD~1..HEAD"]);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("must not touch ledger/*.jsonl");
	});

	it("accepts the install swap shape", () => {
		const placeholder = line("id-ph", "Grizzled Bear", "dom", "45");
		const dir = initRepo(`${placeholder}\n${BOLT}\n`, `${BEAR}\n`);
		// The upgrade swap: pending line leaves, cube placeholder is
		// replaced by the installed printing.
		commit(
			dir,
			{
				"cube.jsonl": `${BEAR}\n${BOLT}\n`,
				"pending.jsonl": "",
			},
			"ledger(pending-install): Grizzled Bear [dom #45]\n\nId: id-bear\nOwner: ian\n",
		);
		const res = lint(dir, ["--range", "HEAD~1..HEAD"]);
		expect(res.status).toBe(0);
	});

	it("rejects a folded install (two pending lines leaving)", () => {
		const placeholder = line("id-ph", "Grizzled Bear", "dom", "45");
		const dir = initRepo(`${placeholder}\n${BOLT}\n`, `${BEAR}\n${ZURAN}\n`);
		commit(
			dir,
			{
				"cube.jsonl": `${BEAR}\n${BOLT}\n`,
				"pending.jsonl": "",
			},
			"ledger(pending-install): Grizzled Bear [dom #45]\n\nId: id-bear\nOwner: ian\n",
		);
		const res = lint(dir, ["--range", "HEAD~1..HEAD"]);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("pending removals");
	});

	it("still rejects non-ledger subjects touching data lines", () => {
		const dir = initRepo(`${BOLT}\n`);
		commit(dir, { "cube.jsonl": `${BOLT}\n${ZURAN}\n` }, "fix: tweak data");
		const res = lint(dir, ["--range", "HEAD~1..HEAD"]);
		expect(res.status).toBe(1);
		expect(res.stderr).toMatch(/error \[/);
	});

	it("ignores commits that only touch non-data ledger files", () => {
		const dir = initRepo(`${BOLT}\n`);
		writeFileSync(join(dir, "ledger", "sets.json"), "{}");
		spawnSync("git", ["add", "-A"], { cwd: dir, encoding: "utf8" });
		spawnSync(
			"git",
			["commit", "-q", "-m", "ledger(update-sets): refresh cache"],
			{ cwd: dir, encoding: "utf8" },
		);
		const res = lint(dir, ["--range", "HEAD~1..HEAD"]);
		expect(res.status).toBe(0);
	});
});
