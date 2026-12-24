// Behavior tests for the generator's history step (docs/workflow.md §
// History page). Each test builds a scratch git repo in tmp via
// child_process and drives buildHistory() — the same surface generate.mjs's
// main calls — then asserts on the returned entries and error records, so
// the era rule, the squash-merge backstop, the shallow refusal, the merge
// skip, and the completeness invariant each have a fixture.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildHistory } from "../scripts/generate.mjs";

let dir;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ledger-history-"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const git = (...args) =>
	execFileSync("git", args, { cwd: dir, encoding: "utf8" });

const setup = () => {
	git("init", "-b", "main");
	git("config", "user.name", "Test Runner");
	git("config", "user.email", "test@example.com");
	git("config", "core.autocrlf", "false");
};

/** Write + commit one ledger file at a fixed author date; returns the sha. */
function commit(path, content, message, date = "2026-12-24T10:00:00+08:00") {
	mkdirSync(join(dir, "ledger"), { recursive: true });
	writeFileSync(join(dir, path), content);
	git("add", path);
	execFileSync("git", ["commit", "--no-verify", "-m", message], {
		cwd: dir,
		encoding: "utf8",
		env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
	});
	return git("rev-parse", "HEAD").trim();
}

const line = (id) =>
	`${JSON.stringify({ name: id, scryfall_id: id, set: "m10", collector_number: "1" })}\n`;

const build = (cube, pending = [], opts = {}) =>
	buildHistory({
		cubeLines: cube.map((id) => ({ scryfall_id: id })),
		pendingLines: pending.map((id) => ({ scryfall_id: id })),
		repoDir: dir,
		...opts,
	});

describe("history step", () => {
	it("summarizes pre-format commits and covers their ids via the diff", () => {
		setup();
		commit(
			"ledger/cube.jsonl",
			`${line("id-a")}${line("id-b")}`,
			"feat: add ledger data",
			"2026-12-24T10:00:00+08:00",
		);
		commit(
			"ledger/pending.jsonl",
			line("id-p"),
			"chore: seed pending queue",
			"2026-12-24T11:00:00+08:00",
		);
		commit(
			"ledger/pending.jsonl",
			"",
			"ledger(pending-reject): intake cleared; no cards incoming\n\nCount: 1\nReason: pending queue held pre-ledger placeholders\n",
			"2026-12-24T12:00:00+08:00",
		);

		const { data, errors } = build(["id-a", "id-b"]);

		expect(errors).toEqual([]);
		expect(data.entries.length).toBe(3);
		// Newest first, every entry legacy-era: summarized, cards null.
		for (const e of data.entries) {
			expect(e.action).toBe("legacy");
			expect(e.cards).toBeNull();
		}
		const [reject, seed, initial] = data.entries;
		expect(reject.subject).toBe(
			"ledger(pending-reject): intake cleared; no cards incoming",
		);
		expect(reject.summary).toBe("-1 cards");
		expect(reject.date).toBe("2026-12-24T12:00:00+08:00");
		expect(seed.summary).toBe("+1 cards");
		expect(initial.subject).toBe("feat: add ledger data");
		expect(initial.summary).toBe("+2 cards");
		expect(initial.date).toBe("2026-12-24T10:00:00+08:00");
		expect(initial.sha).toMatch(/^[0-9a-f]{7,}$/);
	});

	it("parses post-era commits into entries with subject cards and trailers", () => {
		setup();
		commit(
			"ledger/cube.jsonl",
			`${line("id-a")}${line("id-b")}`,
			"feat: add ledger data",
		);
		const sha = commit(
			"ledger/cube.jsonl",
			`${line("id-a")}${line("id-b")}${line("id-zuran")}`,
			"ledger(add): Zuran Orb [2ed 281]\n\nId: id-zuran\nOwner: ian\nReason: rediscovered in a binder\n",
			"2026-12-24T11:00:00+08:00",
		);

		const { data, errors } = build(["id-a", "id-b", "id-zuran"]);

		expect(errors).toEqual([]);
		expect(data.entries.length).toBe(2);
		const [add, initial] = data.entries;
		expect(add.action).toBe("add");
		expect(add.cards).toEqual([
			{ name: "Zuran Orb", set: "2ed", collectorNumber: "281" },
		]);
		expect(add.owner).toBe("ian");
		expect(add.reason).toBe("rediscovered in a binder");
		expect(add.summary).toBe("");
		expect(add.subject).toBe("ledger(add): Zuran Orb [2ed 281]");
		expect(add.date).toBe("2026-12-24T11:00:00+08:00");
		expect(sha.startsWith(add.sha)).toBe(true);
		expect(initial.action).toBe("legacy");
	});

	it("records a post-era bulk import from its Card: lines and diff", () => {
		setup();
		commit("ledger/cube.jsonl", `${line("id-a")}${line("id-b")}`, "feat: seed");
		commit(
			"ledger/cube.jsonl",
			`${line("id-a")}${line("id-b")}${line("id-zuran")}`,
			"ledger(import): initial cube import\n\nCount: 1\nCard: Zuran Orb [2ed 281]\n",
		);

		// The import is the era boundary; its Card: lines name the printing
		// and its diff carries the id, so coverage holds without an Id trailer.
		const { data, errors } = build(["id-a", "id-b", "id-zuran"]);

		expect(errors).toEqual([]);
		const [imp] = data.entries;
		expect(imp.action).toBe("import");
		expect(imp.cards).toEqual([
			{ name: "Zuran Orb", set: "2ed", collectorNumber: "281" },
		]);
		expect(imp.summary).toBe("initial cube import");
	});

	it("hard-fails on a malformed post-era commit; removing it recovers", () => {
		setup();
		commit(
			"ledger/cube.jsonl",
			`${line("id-a")}${line("id-b")}`,
			"feat: add ledger data",
		);
		commit(
			"ledger/cube.jsonl",
			`${line("id-a")}${line("id-b")}${line("id-zuran")}`,
			"ledger(add): Zuran Orb [2ed 281]\n\nId: id-zuran\n",
		);
		const badSha = commit(
			"ledger/cube.jsonl",
			`${line("id-a")}${line("id-zuran")}`,
			"ledger(remove): Archon of Cruelty [mh2 75]\n",
		);

		const failed = build(["id-a", "id-zuran"]);
		expect(failed.errors.length).toBe(1);
		expect(failed.errors[0].rule).toBe("missing-id");
		expect(failed.errors[0].sha).toBe(badSha);
		expect(failed.errors[0].message).toContain("Id:");

		git("reset", "--hard", "HEAD~1");
		const recovered = build(["id-a", "id-b", "id-zuran"]);
		expect(recovered.errors).toEqual([]);
		expect(recovered.data.entries.map((e) => e.action)).toEqual([
			"add",
			"legacy",
		]);
	});

	it("names ledger ids that no history entry covers", () => {
		setup();
		commit(
			"ledger/cube.jsonl",
			`${line("id-a")}${line("id-b")}`,
			"feat: add ledger data",
		);
		// The working tree gains a card that no commit's diff ever carried —
		// exactly the dropped-record state the invariant exists to catch.
		writeFileSync(
			join(dir, "ledger/cube.jsonl"),
			`${line("id-a")}${line("id-b")}${line("id-d")}`,
		);

		const { data, errors } = build(["id-a", "id-b", "id-d"]);

		expect(data).not.toBeNull();
		expect(errors.length).toBe(1);
		expect(errors[0].rule).toBe("completeness");
		expect(errors[0].message).toContain("id-d");
		expect(errors[0].message).not.toContain("id-a");
	});

	it("refuses a shallow clone", () => {
		setup();
		commit("ledger/cube.jsonl", line("id-a"), "feat: add ledger data");

		const { data, errors } = build(["id-a"], [], { isShallow: () => true });

		expect(data).toBeNull();
		expect(errors.length).toBe(1);
		expect(errors[0].rule).toBe("shallow");
	});

	it("skips merge commits, recording the commits they bring in", () => {
		setup();
		commit(
			"ledger/cube.jsonl",
			line("id-a"),
			"feat: add ledger data",
			"2026-12-24T10:00:00+08:00",
		);
		git("switch", "-c", "side");
		commit(
			"ledger/pending.jsonl",
			line("id-fblthp"),
			"ledger(pending-add): Fblthp [mom 435]\n\nId: id-fblthp\nOwner: ryan\n",
			"2026-12-24T11:00:00+08:00",
		);
		git("switch", "main");
		git("merge", "--no-ff", "-m", "Merge branch 'side'", "side");

		const { data, errors } = build(["id-a"], ["id-fblthp"]);

		expect(errors).toEqual([]);
		expect(data.entries.length).toBe(2);
		const [add, initial] = data.entries;
		expect(add.action).toBe("pending-add");
		expect(add.cards).toEqual([
			{ name: "Fblthp", set: "mom", collectorNumber: "435" },
		]);
		expect(add.owner).toBe("ryan");
		expect(initial.action).toBe("legacy");
		for (const e of data.entries)
			expect(e.subject.startsWith("Merge")).toBe(false);
	});
});
