// Behavior tests for the full-ledger audit. Every test drives audit() —
// the same surface the CLI wrapper calls — with a stubbed Scryfall client
// and a seeded ledger dir in tmp, then asserts on the exit code and the
// stdout/stderr text. The git seams are injected: changed-line extraction
// runs as the pure changedLineIds() over synthetic base/head contents and
// the shallow check is a stub, so no test touches git history.
// Fixtures (cards, lines, stub client, seed harness) are shared with
// tests/cube-cli.test.mjs and live in ./helpers.mjs.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { audit, changedLineIds } from "../scripts/enrich.mjs";
import { serializeLedger } from "../scripts/lib/schema.mjs";
import {
	archonLine,
	card,
	cubeLine,
	pendingLine,
	seedDir,
	stubClient,
} from "./helpers.mjs";

let dir;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ledger-verify-"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const seed = (cube, pending = []) => seedDir(dir, cube, pending);

async function runAudit(mode, opts = {}) {
	const stdout = [];
	const stderr = [];
	const client = opts.client ?? stubClient();
	const code = await audit({
		ledgerDir: dir,
		mode,
		client,
		isShallow: opts.isShallow ?? (() => false),
		readBaseFile: opts.readBaseFile,
		out: (s) => stdout.push(s),
		err: (s) => stderr.push(s),
	});
	return { code, client, stdout: stdout.join(""), stderr: stderr.join("") };
}

/** Base contents a --changed test feeds through the readBaseFile seam. */
const baseFiles = (overrides = {}) => ({
	"ledger/cube.jsonl": readFileSync(join(dir, "cube.jsonl"), "utf8"),
	"ledger/pending.jsonl": readFileSync(join(dir, "pending.jsonl"), "utf8"),
	...overrides,
});

// ---------------------------------------------------------------------------
// Changed-line extraction (the pure core of --changed)

describe("changedLineIds", () => {
	it("selects added and modified ids, skips unchanged and removed ones", () => {
		const base = serializeLedger([cubeLine(), archonLine()]);
		const head = serializeLedger([
			cubeLine({ mana_value: 2 }),
			archonLine(),
			cubeLine({
				name: "Zuran Orb",
				scryfall_id: "id-zuran",
				set: "2ed",
				collector_number: "281",
				color_category: "colorless",
				mana_value: 0,
				mana_cost: "",
				rarity: "common",
				type_line: "Artifact",
			}),
		]);
		// A Set — file order is not part of the contract
		expect(
			[...changedLineIds({ baseContent: base, headContent: head })].sort(),
		).toEqual(["id-bolt", "id-zuran"]);
	});

	it("skips lines removed from the head — nothing left to check", () => {
		const base = serializeLedger([cubeLine(), archonLine()]);
		const head = serializeLedger([archonLine()]);
		expect([
			...changedLineIds({ baseContent: base, headContent: head }),
		]).toEqual([]);
	});

	it("treats every head line as added when the file is new at the base", () => {
		const head = serializeLedger([cubeLine()]);
		expect([
			...changedLineIds({ baseContent: undefined, headContent: head }),
		]).toEqual(["id-bolt"]);
	});
});

// ---------------------------------------------------------------------------
// --offline — the local gates, no network

describe("audit --offline", () => {
	it("passes a clean ledger without any client call", async () => {
		seed([cubeLine(), archonLine()]);
		const { code, client, stdout } = await runAudit("offline");
		expect(code).toBe(0);
		expect(client.calls).toEqual([]);
		expect(stdout).toMatch(
			/^audit ok: offline, 2 lines, 0 re-resolved, \d+ms\n$/,
		);
	});

	it("reports schema violations with the gate named", async () => {
		seed([cubeLine({ status: "banana" })]);
		const { code, stderr } = await runAudit("offline");
		expect(code).toBe(1);
		expect(stderr).toContain("error [G3 schema]");
		expect(stderr).toContain("bad status banana");
	});

	it("cannot see derived-field drift — that check needs the network", async () => {
		seed([cubeLine({ mana_value: 2 })]);
		const { code, client } = await runAudit("offline");
		expect(code).toBe(0);
		expect(client.calls).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// --all — re-resolve every line (G1 + G2)

describe("audit --all", () => {
	it("passes a clean ledger and re-resolves every line", async () => {
		seed([cubeLine(), archonLine()]);
		const { code, client, stdout } = await runAudit("all");
		expect(code).toBe(0);
		expect(client.calls).toHaveLength(2);
		expect(stdout).toMatch(/^audit ok: all, 2 lines, 2 re-resolved, \d+ms\n$/);
	});

	it("names line, field, expected, and stored on derived-field drift", async () => {
		seed([cubeLine({ mana_value: 2 })]);
		const { code, stderr } = await runAudit("all");
		expect(code).toBe(1);
		expect(stderr).toContain(
			"error [G2 derived fields] cube.jsonl[1] Lightning Bolt: mana_value expected 1, stored 2",
		);
		expect(stderr).toContain("1 violation");
	});

	it("audits pending.jsonl lines with their own file and number", async () => {
		seed([], [pendingLine({ mana_value: 2 })]);
		const { code, stderr } = await runAudit("all");
		expect(code).toBe(1);
		expect(stderr).toContain(
			"error [G2 derived fields] pending.jsonl[1] Lightning Bolt: mana_value expected 1, stored 2",
		);
	});

	it("reports a resolution failure as G1 and keeps auditing", async () => {
		seed([
			cubeLine(),
			cubeLine({
				name: "Zuran Orb",
				scryfall_id: "id-zuran",
				set: "2ed",
				collector_number: "999",
				color_category: "colorless",
				mana_value: 0,
				mana_cost: "",
				rarity: "common",
				type_line: "Artifact",
			}),
		]);
		const { code, stderr } = await runAudit("all");
		expect(code).toBe(1);
		expect(stderr).toContain(
			"error [G1 exact-print] no Scryfall card for 2ed 999 (en)",
		);
	});

	it("reports a stored scryfall_id that does not match the resolved printing", async () => {
		seed([cubeLine({ scryfall_id: "id-other" })]);
		const { code, stderr } = await runAudit("all");
		expect(code).toBe(1);
		expect(stderr).toContain(
			"error [G1 exact-print] cube.jsonl[1] Lightning Bolt: resolves to scryfall_id id-bolt, stored id-other",
		);
	});

	it("rejects a foil flag on a printing without a foil finish", async () => {
		seed([
			cubeLine({
				name: "Zuran Orb",
				scryfall_id: "id-zuran",
				set: "2ed",
				collector_number: "281",
				color_category: "colorless",
				mana_value: 0,
				mana_cost: "",
				rarity: "common",
				type_line: "Artifact",
				foil: true,
			}),
		]);
		const { code, stderr } = await runAudit("all");
		expect(code).toBe(1);
		expect(stderr).toContain(
			"error [G2 derived fields] cube.jsonl[1] Zuran Orb: foil expected false, stored true",
		);
	});

	it("prints progress every 50 lines", async () => {
		const many = Array.from({ length: 51 }, (_, i) => {
			const n = String(i + 1);
			return {
				line: cubeLine({ scryfall_id: `id-${n}`, collector_number: n }),
				card: card({ id: `id-${n}`, collector_number: n }),
			};
		});
		seed(many.map((m) => m.line));
		const { code, stderr } = await runAudit("all", {
			client: stubClient(many.map((m) => m.card)),
		});
		expect(code).toBe(0);
		expect(stderr).toContain("audit: 50/51 lines\n");
		expect(stderr).not.toContain("audit: 51/51");
	});

	it("aborts with exit 4 when the client reports a network error", async () => {
		const client = stubClient([]);
		client.getCardByPrinting = async () => {
			const err = new Error("fetch failed");
			err.gate = "G1";
			err.code = "network";
			throw err;
		};
		seed([cubeLine()]);
		const { code, stderr } = await runAudit("all", { client });
		expect(code).toBe(4);
		expect(stderr).toContain("error [G1 exact-print] fetch failed");
	});
});

// ---------------------------------------------------------------------------
// --changed — re-resolve only the lines that differ from the base ref

describe("audit --changed", () => {
	it("re-resolves nothing when the ledger matches the base", async () => {
		seed([cubeLine(), archonLine()]);
		const { code, client, stdout } = await runAudit("changed", {
			readBaseFile: (path) => baseFiles()[path],
		});
		expect(code).toBe(0);
		expect(client.calls).toEqual([]);
		expect(stdout).toMatch(
			/^audit ok: changed, 2 lines, 0 re-resolved, \d+ms\n$/,
		);
	});

	it("re-resolves only the modified line and names its drift", async () => {
		seed([cubeLine({ mana_value: 2 }), archonLine()]);
		const base = baseFiles({
			"ledger/cube.jsonl": serializeLedger([cubeLine(), archonLine()]),
		});
		const { code, client, stderr } = await runAudit("changed", {
			readBaseFile: (path) => base[path],
		});
		expect(code).toBe(1);
		expect(client.calls).toEqual([["printing", "m10", "146", "en"]]);
		// archon (color_category b) sorts before bolt (r) in file order
		expect(stderr).toContain(
			"error [G2 derived fields] cube.jsonl[2] Lightning Bolt: mana_value expected 1, stored 2",
		);
	});

	it("re-resolves every line when the file is absent from the base", async () => {
		seed([cubeLine(), archonLine()]);
		const { code, client } = await runAudit("changed", {
			readBaseFile: () => undefined,
		});
		expect(code).toBe(0);
		expect(client.calls).toHaveLength(2);
	});
});

// ---------------------------------------------------------------------------
// Shallow-clone refusal

describe("shallow refusal", () => {
	it("refuses --all with exit 4 before any client call", async () => {
		seed([cubeLine()]);
		const { code, client, stderr } = await runAudit("all", {
			isShallow: () => true,
		});
		expect(code).toBe(4);
		expect(client.calls).toEqual([]);
		expect(stderr).toContain(
			"error [G2 derived fields] shallow clone — git history is truncated, cannot audit reliably",
		);
	});

	it("refuses --changed the same way", async () => {
		seed([cubeLine()]);
		const { code } = await runAudit("changed", { isShallow: () => true });
		expect(code).toBe(4);
	});

	it("does not apply to --offline", async () => {
		seed([cubeLine()]);
		const { code } = await runAudit("offline", { isShallow: () => true });
		expect(code).toBe(0);
	});
});

// ---------------------------------------------------------------------------
// Load and usage errors

describe("audit load and usage", () => {
	it("exits 2 when cube.jsonl is missing", async () => {
		const { code, stderr } = await runAudit("offline");
		expect(code).toBe(2);
		expect(stderr).toContain("file is missing");
	});

	it("rejects an unknown mode with the usage text", async () => {
		seed([cubeLine()]);
		const { code, stderr } = await runAudit("quick");
		expect(code).toBe(2);
		expect(stderr).toContain("mode must be one of changed all offline");
		expect(stderr).toContain("usage: node scripts/enrich.mjs");
	});
});

// ---------------------------------------------------------------------------
// The CLI wrapper

describe("CLI wrapper", () => {
	it("runs --offline with LEDGER_DIR from the environment", () => {
		seed([cubeLine(), archonLine()]);
		const cli = fileURLToPath(
			new URL("../scripts/enrich.mjs", import.meta.url),
		);
		const stdout = execFileSync(process.execPath, [cli, "--offline"], {
			env: { ...process.env, LEDGER_DIR: dir },
			encoding: "utf8",
		});
		expect(stdout).toMatch(
			/^audit ok: offline, 2 lines, 0 re-resolved, \d+ms\n$/,
		);
	});

	it("rejects a call with no mode flag", () => {
		seed([cubeLine()]);
		const cli = fileURLToPath(
			new URL("../scripts/enrich.mjs", import.meta.url),
		);
		let code = 0;
		try {
			execFileSync(process.execPath, [cli], {
				env: { ...process.env, LEDGER_DIR: dir },
				encoding: "utf8",
				stdio: ["ignore", "ignore", "pipe"],
			});
		} catch (err) {
			code = err.status;
		}
		expect(code).toBe(2);
	});
});
