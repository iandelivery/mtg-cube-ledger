// Tests for the ledger commit-message grammar (docs/workflow.md § Commit
// format): the doc's own examples must parse, serialize must round-trip
// them byte-for-byte, each invalid case must fail with its rule, and the
// CLI's range mode must skip merges and catch a bad commit in a real tmp
// git repo. The suite drives the CLI through child_process so the range
// mode's git plumbing runs exactly as CI runs it.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	ACTIONS,
	parseCommitMessage,
	serializeCommitMessage,
} from "../scripts/lib/commits.mjs";

const LINT = fileURLToPath(
	new URL("../scripts/lint-ledger-commits.mjs", import.meta.url),
);

// The exact examples from workflow.md § Commit format (the `...` in the
// import example is doc elision; the real message repeats Card lines).
const ID = "5403b49d-03a7-4cc3-af3c-df098c1c9c2e";
const EXAMPLES = {
	add: "ledger(add): Zuran Orb [2ed 281]\n\nId: id-zuran\nOwner: ian\n",
	edit: "ledger(edit): Lightning Bolt [m10 146]; corrected language to ja\n\nId: id-bolt\n",
	remove: "ledger(remove): Zuran Orb [2ed 281]\n\nId: id-zuran\n",
	"pending-add": `ledger(pending-add): Cabal Ritual [tor 51]\n\nId: ${ID}\nOwner: Ryan Ke\n`,
	"pending-edit": `ledger(pending-edit): Cabal Ritual [tor 51]; language corrected to ja\n\nId: ${ID}\n`,
	"pending-verify": `ledger(pending-verify): Cabal Ritual [tor 51]\n\nId: ${ID}\n`,
	"pending-reject":
		"ledger(pending-reject): Fblthp [mom 435]; not the printing we bought\n\nId: 9a4d1fef-14a4-5bc4-a2f3-8fa5c2ee51d9\nReason: wrong card, kept as trade stock\n",
	"pending-install": `ledger(pending-install): Cabal Ritual [tor 51]\n\nId: ${ID}\n`,
	"update-sets": "ledger(update-sets): refresh catalog for MH3\n",
	audit: "ledger(audit): quarterly full verify, no drift\n",
	import:
		"ledger(import): initial cube import\n\nCount: 2\nCard: Animate Dead [pd3 16]\nCard: Archon of Cruelty [mh2 75]\n",
};

describe("parseCommitMessage", () => {
	it("parses a valid message for every action", () => {
		for (const action of ACTIONS) expect(EXAMPLES[action]).toBeDefined();
		for (const [action, message] of Object.entries(EXAMPLES)) {
			const parsed = parseCommitMessage(message);
			expect(parsed.error).toBeUndefined();
			expect(parsed.action).toBe(action);
		}
	});

	it("extracts card, summary, body, and trailers", () => {
		const parsed = parseCommitMessage(EXAMPLES["pending-reject"]);
		expect(parsed).toEqual({
			type: "ledger",
			action: "pending-reject",
			card: { name: "Fblthp", set: "mom", collectorNumber: "435" },
			summary: "not the printing we bought",
			body: "",
			trailers: {
				id: "9a4d1fef-14a4-5bc4-a2f3-8fa5c2ee51d9",
				reason: "wrong card, kept as trade stock",
			},
		});
		const bulk = parseCommitMessage(EXAMPLES.import);
		expect(bulk.card).toBeNull();
		expect(bulk.summary).toBe("initial cube import");
		expect(bulk.trailers.count).toBe(2);
		expect(bulk.trailers.cards).toEqual([
			{ name: "Animate Dead", set: "pd3", collectorNumber: "16" },
			{ name: "Archon of Cruelty", set: "mh2", collectorNumber: "75" },
		]);
	});

	it("keeps free-text body and folds wrapped trailer values", () => {
		const parsed = parseCommitMessage(
			[
				"ledger(pending-reject): Fblthp [mom 435]",
				"",
				"Found in trade binder; pulling from the cube lineup.",
				"",
				"Id: id-fblthp",
				"Reason: wrong card, kept as trade stock and",
				"the printing we actually bought is mom 436",
			].join("\n"),
		);
		expect(parsed.error).toBeUndefined();
		expect(parsed.body).toBe(
			"Found in trade binder; pulling from the cube lineup.",
		);
		expect(parsed.trailers.reason).toBe(
			"wrong card, kept as trade stock and the printing we actually bought is mom 436",
		);
	});

	it("ignores git comment lines from the hook message file", () => {
		const message = [
			"ledger(update-sets): refresh catalog",
			"# Please enter the commit message above.",
			"# lines starting with # are removed.",
		].join("\n");
		expect(parseCommitMessage(message).error).toBeUndefined();
	});

	it("round-trips every example through serialize byte-for-byte", () => {
		for (const message of Object.values(EXAMPLES)) {
			const parsed = parseCommitMessage(message);
			expect(serializeCommitMessage(parsed)).toBe(message);
			expect(parseCommitMessage(serializeCommitMessage(parsed))).toEqual(
				parsed,
			);
		}
	});
});

describe("parseCommitMessage failures", () => {
	const rulesOf = (message) =>
		parseCommitMessage(message).error.map((e) => e.rule);

	it("rejects an unknown scope", () => {
		expect(
			rulesOf(`ledger(frobnicate): Zuran Orb [2ed 281]\n\nId: id-zuran\n`),
		).toEqual(["unknown-scope"]);
	});

	it("rejects a card action whose subject lacks the printing bracket", () => {
		expect(rulesOf("ledger(add): Zuran Orb\n\nId: id-zuran\n")).toEqual([
			"missing-bracket",
		]);
	});

	it("rejects bad subject grammar", () => {
		expect(rulesOf("ledger(add): [tor 51]\n\nId: id-x\n")).toEqual([
			"bad-subject",
		]);
		expect(rulesOf("ledger: something happened\n")).toEqual(["bad-subject"]);
		expect(rulesOf("ledger(update-sets):\n")).toEqual(["bad-subject"]);
	});

	it("rejects a card action without Id", () => {
		expect(rulesOf("ledger(pending-add): Cabal Ritual [tor 51]\n")).toEqual([
			"missing-id",
		]);
	});

	it("rejects pending-reject without Reason", () => {
		const withoutReason = EXAMPLES["pending-reject"]
			.split("\n")
			.filter((line) => !line.startsWith("Reason:"))
			.join("\n");
		expect(rulesOf(withoutReason)).toEqual(["missing-reason"]);
	});

	it("rejects import without Count and without Card lines", () => {
		const withoutCount = EXAMPLES.import.replace("Count: 2\n", "");
		const withoutCards = EXAMPLES.import
			.split("\n")
			.filter((line) => !line.startsWith("Card:"))
			.join("\n");
		expect(rulesOf(withoutCount)).toEqual(["missing-count"]);
		expect(rulesOf(withoutCards)).toEqual(["missing-cards"]);
		expect(rulesOf("ledger(import): initial cube import\n")).toEqual([
			"missing-count",
			"missing-cards",
		]);
	});

	it("rejects unknown trailer keys", () => {
		expect(
			rulesOf(
				"ledger(add): Zuran Orb [2ed 281]\n\nId: id-zuran\nSigned-off-by: ian\n",
			),
		).toEqual(["unknown-trailer"]);
	});

	it("rejects a non-integer Count and a malformed Card line", () => {
		const importMessage = "ledger(import): initial cube import\n\n";
		expect(
			rulesOf(`${importMessage}Count: many\nCard: Animate Dead [pd3 16]\n`),
		).toEqual(["bad-count"]);
		expect(rulesOf(`${importMessage}Count: 1\nCard: Animate Dead\n`)).toEqual([
			"bad-card-line",
		]);
	});

	it("rejects a non-ledger subject on a ledger-touching commit (squash backstop)", () => {
		expect(
			rulesOf("feat(ledger): cube CRUD CLI (#22)\n\nbuilt by the squash\n"),
		).toEqual(["unknown-type"]);
	});
});

describe("CLI", () => {
	let repo;
	let msgDir;

	const git = (args) =>
		execFileSync("git", args, { cwd: repo, encoding: "utf8" });
	const lint = (args) =>
		spawnSync(process.execPath, [LINT, ...args], {
			cwd: repo,
			encoding: "utf8",
		});

	beforeAll(() => {
		repo = mkdtempSync(join(tmpdir(), "ledger-lint-"));
		msgDir = mkdtempSync(join(tmpdir(), "ledger-lint-msg-"));
		git(["init"]);
		git(["config", "user.name", "Ledger Test"]);
		git(["config", "user.email", "ledger@example.com"]);

		mkdirSync(join(repo, "ledger"));
		const cube = join(repo, "ledger", "cube.jsonl");
		const pending = join(repo, "ledger", "pending.jsonl");
		writeFileSync(
			cube,
			'{"scryfall_id":"id-bolt","name":"Lightning Bolt","set":"m10","collector_number":"146"}\n',
		);
		git(["add", "."]);
		git(["commit", "-m", "chore: seed the ledger"]);

		// pending-add writes the intake line into pending.jsonl, exactly one.
		writeFileSync(
			pending,
			'{"scryfall_id":"id-ritual","name":"Cabal Ritual","set":"tor","collector_number":"51"}\n',
		);
		git(["add", "."]);
		git([
			"commit",
			"-m",
			"ledger(pending-add): Cabal Ritual [tor #51]",
			"-m",
			`Id: id-ritual\nOwner: Ryan Ke`,
		]);

		// The deliberately bad commit: a card action without the Id trailer.
		writeFileSync(
			cube,
			'{"scryfall_id":"id-bolt","name":"Lightning Bolt","set":"m10","collector_number":"146"}\n{"scryfall_id":"id-zuran","name":"Zuran Orb","set":"2ed","collector_number":"281"}\n',
		);
		git(["add", "."]);
		git(["commit", "-m", "ledger(add): Zuran Orb [2ed 281]"]);

		git(["checkout", "-b", "side"]);
		// The install: the pending Cabal Ritual line leaves, the cube
		// gains exactly that card.
		writeFileSync(
			cube,
			'{"scryfall_id":"id-bolt","name":"Lightning Bolt","set":"m10","collector_number":"146"}\n{"scryfall_id":"id-zuran","name":"Zuran Orb","set":"2ed","collector_number":"281"}\n{"scryfall_id":"id-ritual","name":"Cabal Ritual","set":"tor","collector_number":"51"}\n',
		);
		writeFileSync(pending, "");
		git(["add", "."]);
		git([
			"commit",
			"-m",
			"ledger(pending-install): Cabal Ritual [tor #51]",
			"-m",
			"Id: id-ritual",
		]);
		git(["checkout", "-"]);
		git([
			"merge",
			"--no-ff",
			"side",
			"-m",
			"Merge pull request #99 from iandelivery/feat/ledger-ops",
		]);
	});

	afterAll(() => {
		rmSync(repo, { recursive: true, force: true });
		rmSync(msgDir, { recursive: true, force: true });
	});

	it("passes a range whose only ledger commit is valid", () => {
		// The side branch descends from the bad commit, so the valid-only
		// range must start at the bad commit itself.
		const res = lint(["--range", "HEAD~1..side"]);
		expect(res.status).toBe(0);
		expect(res.stderr).toBe("");
	});

	it("fails the bad commit by rule and sha and skips the merge", () => {
		// HEAD~2..HEAD holds the merge, the bad commit, and the valid
		// side-branch commit; only the bad one may be named.
		const res = lint(["--range", "HEAD~2..HEAD"]);
		const bad = git(["rev-parse", "HEAD~1"]).trim();
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("error [missing-id]");
		expect(res.stderr).toContain(bad);
		expect(res.stderr).not.toContain("Merge pull request");
	});

	it("passes an empty range", () => {
		const res = lint(["--range", "HEAD..HEAD"]);
		expect(res.status).toBe(0);
		expect(res.stderr).toBe("");
	});

	it("names git itself when the range is not a revision", () => {
		const res = lint(["--range", "not-a-revision"]);
		expect(res.status).toBe(1);
		expect(res.stderr).toContain("error [range] git log failed:");
	});

	it("hook mode passes non-ledger messages and fails broken ledger ones", () => {
		const plain = join(msgDir, "plain.txt");
		writeFileSync(plain, "feat(ui): polish the toolbar\n\nbody line\n");
		const res1 = lint(["--message", plain]);
		expect(res1.status).toBe(0);
		expect(res1.stderr).toBe("");

		const broken = join(msgDir, "broken.txt");
		writeFileSync(broken, "ledger(add): Zuran Orb [2ed 281]\n");
		const res2 = lint(["--message", broken]);
		expect(res2.status).toBe(1);
		expect(res2.stderr).toContain("error [missing-id]");
	});

	it("hook mode accepts the message on stdin", () => {
		const res = spawnSync(process.execPath, [LINT], {
			cwd: repo,
			encoding: "utf8",
			input: "feat(docs): whatever\n",
		});
		expect(res.status).toBe(0);
		expect(res.stderr).toBe("");
	});
});
