// Behavior tests for the pending lifecycle CLI (pending add/edit/verify/
// reject/install/list). Same seam as tests/cube-cli.test.mjs: drive
// cubeMain() with a stubbed Scryfall client and a seeded tmp ledger dir,
// then assert on the exit code, the stdout/stderr text, and the bytes both
// ledger files were left in.
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { serializeLedger } from "../scripts/lib/schema.mjs";
import {
	archonLine,
	cubeLine,
	pendingLine,
	readFile,
	runCli,
	seedDir,
	stableLine,
	stubClient,
	verifiedLine,
} from "./helpers.mjs";

let dir;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ledger-pending-"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const seed = (cube, pending = []) => seedDir(dir, cube, pending);
const readCube = () => readFile(dir, "cube.jsonl");
const readPending = () => readFile(dir, "pending.jsonl");
const run = (argv, client, opts = {}) => runCli(dir, argv, client, opts);

/** The proxy placeholder twin of the default pending bolt line. */
const placeholder = () =>
	cubeLine({ status: "proxy", proxy_style: "faithful" });

// ---------------------------------------------------------------------------
// pending add

describe("pending add", () => {
	it("records the full resolved line, status authentic, uncertain by default", async () => {
		const client = stubClient();
		seed([], []);
		const { code, stdout } = await run(
			["pending", "add", "Zuran Orb", "--owner", "ryan"],
			client,
		);
		expect(code).toBe(0);
		expect(client.calls).toEqual([["search", "Zuran Orb"]]);
		const lines = readPending()
			.split("\n")
			.filter((l) => l !== "");
		expect(lines).toHaveLength(1);
		const zuran = JSON.parse(lines[0]);
		expect(zuran).toMatchObject({
			name: "Zuran Orb",
			scryfall_id: "id-zuran",
			set: "2ed",
			collector_number: "281",
			language: "en",
			status: "authentic",
			uncertain: true,
			owner: "ryan",
			color_category: "colorless",
			mana_value: 0,
			mana_cost: "",
			rarity: "common",
			type_line: "Artifact",
		});
		expect(zuran.proxy_style).toBeUndefined();
		expect(readCube()).toBe(""); // cube.jsonl untouched
		expect(stdout).toContain(
			"ledger(pending-add): Zuran Orb [2ed #281]\n\nId: id-zuran\nOwner: ryan\n",
		);
	});

	it("--verified omits the uncertain flag", async () => {
		seed([], []);
		const { code } = await run(
			["pending", "add", "x", "--id", "id-bolt", "--verified"],
			stubClient(),
		);
		expect(code).toBe(0);
		const bolt = JSON.parse(readPending().trim());
		expect(bolt.uncertain).toBeUndefined();
		expect(bolt.status).toBe("authentic");
	});

	it("refuses --status proxy — pending lines are always authentic", async () => {
		const client = stubClient();
		seed([], []);
		const { code, stderr } = await run(
			[
				"pending",
				"add",
				"Lightning Bolt",
				"--status",
				"proxy",
				"--proxy-style",
				"faithful",
			],
			client,
		);
		expect(code).toBe(2);
		expect(stderr).toContain("Unknown option");
		expect(client.calls).toEqual([]); // refused before any network call
		expect(readPending()).toBe("");
	});

	it("exits 3 (G4) when the id is already in pending.jsonl", async () => {
		seed([], [pendingLine()]);
		const { code, stderr } = await run(
			["pending", "add", "x", "--id", "id-bolt"],
			stubClient(),
		);
		expect(code).toBe(3);
		expect(stderr).toContain("[G4 singleton]");
		expect(stderr).toContain("is already in pending.jsonl");
		expect(readPending()).toBe(serializeLedger([pendingLine()]));
	});
});

// ---------------------------------------------------------------------------
// pending edit

describe("pending edit", () => {
	it("re-resolves the printing on --lang and carries the uncertain flag", async () => {
		const client = stubClient();
		seed([], [pendingLine()]);
		const { code, stdout } = await run(
			["pending", "edit", "id-bolt", "--lang", "ja"],
			client,
		);
		expect(code).toBe(0);
		expect(client.calls).toEqual([["printing", "m10", "146", "ja"]]);
		const bolt = JSON.parse(readPending().trim());
		expect(bolt.scryfall_id).toBe("id-bolt-ja");
		expect(bolt.language).toBe("ja");
		expect(bolt.uncertain).toBe(true);
		expect(stdout).toContain(
			"ledger(pending-edit): Lightning Bolt [m10 #146]\n\nId: id-bolt-ja\n",
		);
	});

	it("refuses --status like pending add does", async () => {
		const client = stubClient();
		seed([], [pendingLine()]);
		const { code } = await run(
			["pending", "edit", "id-bolt", "--status", "authentic"],
			client,
		);
		expect(code).toBe(2);
		expect(client.calls).toEqual([]);
		expect(readPending()).toBe(serializeLedger([pendingLine()]));
	});
});

// ---------------------------------------------------------------------------
// pending verify

describe("pending verify", () => {
	it("re-resolves the recorded printing and clears uncertain", async () => {
		const client = stubClient();
		seed([], [pendingLine()]);
		const { code, stdout } = await run(
			["pending", "verify", "id-bolt"],
			client,
		);
		expect(code).toBe(0);
		expect(client.calls).toEqual([["printing", "m10", "146", "en"]]);
		const bolt = JSON.parse(readPending().trim());
		expect(bolt.uncertain).toBeUndefined();
		expect(bolt.scryfall_id).toBe("id-bolt");
		expect(stdout).toContain(
			"ledger(pending-verify): Lightning Bolt [m10 #146]\n\nId: id-bolt\n",
		);
	});

	it("is a no-op success on an already-verified line — no network, no write", async () => {
		const client = stubClient();
		const clean = verifiedLine();
		seed([], [clean]);
		const before = readPending();
		const { code, stdout } = await run(
			["pending", "verify", "id-bolt"],
			client,
		);
		expect(code).toBe(0);
		expect(client.calls).toEqual([]);
		expect(readPending()).toBe(before);
		expect(stdout).toContain("already verified: Lightning Bolt [m10 #146]");
	});

	it("re-resolves a changed recorded printing to the new id", async () => {
		const client = stubClient();
		// The stored scryfall_id is stale; the recorded set/collector/lang
		// resolves to a different Scryfall id, which the line adopts.
		seed([], [pendingLine({ scryfall_id: "id-bolt-stale" })]);
		const { code } = await run(["pending", "verify", "id-bolt-stale"], client);
		expect(code).toBe(0);
		const bolt = JSON.parse(readPending().trim());
		expect(bolt.scryfall_id).toBe("id-bolt");
		expect(bolt.uncertain).toBeUndefined();
	});

	it("exit 1 (G1) when the recorded printing no longer resolves; file untouched", async () => {
		const client = stubClient();
		seed([], [pendingLine({ set: "mh2", collector_number: "999" })]);
		const before = readPending();
		const { code, stderr } = await run(
			["pending", "verify", "id-bolt"],
			client,
		);
		expect(code).toBe(1);
		expect(stderr).toContain("no Scryfall card for mh2 999 (en)");
		expect(readPending()).toBe(before);
	});
});

// ---------------------------------------------------------------------------
// pending reject

describe("pending reject", () => {
	it("requires --reason (exit 2); an empty reason counts as missing", async () => {
		const client = stubClient();
		seed([], [pendingLine()]);
		const { code, stderr } = await run(
			["pending", "reject", "id-bolt"],
			client,
		);
		expect(code).toBe(2);
		expect(stderr).toContain("pending reject requires --reason");
		const empty = await run(
			["pending", "reject", "id-bolt", "--reason", ""],
			client,
		);
		expect(empty.code).toBe(2);
		expect(readPending()).toBe(serializeLedger([pendingLine()]));
	});

	it("removes only the pending line and prints the Reason: commit", async () => {
		const client = stubClient();
		seed([cubeLine(), archonLine()], [pendingLine()]);
		const { code, stdout } = await run(
			[
				"pending",
				"reject",
				"id-bolt",
				"--reason",
				"wrong printing, kept as trade stock",
			],
			client,
		);
		expect(code).toBe(0);
		expect(client.calls).toEqual([]); // no network on reject
		expect(readPending()).toBe("");
		expect(readCube()).toBe(serializeLedger([cubeLine(), archonLine()]));
		expect(stdout).toContain(
			"ledger(pending-reject): Lightning Bolt [m10 #146]; wrong printing, kept as trade stock\n\nId: id-bolt\nReason: wrong printing, kept as trade stock\n",
		);
	});

	it("refuses a cube-only key — reject only touches pending lines", async () => {
		seed([cubeLine()], []);
		const { code, stderr } = await run(
			["pending", "reject", "id-bolt", "--reason", "x"],
			stubClient(),
		);
		expect(code).toBe(1);
		expect(stderr).toContain(
			'no pending line with scryfall_id or name "id-bolt"',
		);
	});
});

// ---------------------------------------------------------------------------
// pending install

describe("pending install", () => {
	it("swaps a proxy placeholder: adopts the pending printing and flags, falls back to the placeholder's owner", async () => {
		const client = stubClient();
		const spot = placeholder(); // proxy, faithful, owner ian
		const upgrade = verifiedLine({ foil: true, owner: undefined });
		seed([spot, archonLine()], [upgrade]);
		const { code, stdout } = await run(
			["pending", "install", "id-bolt"],
			client,
		);
		expect(code).toBe(0);
		expect(client.calls).toEqual([]); // install never touches the network
		const lines = readCube()
			.split("\n")
			.filter((l) => l !== "");
		expect(lines).toHaveLength(2); // swap, not insert
		const bolt = JSON.parse(lines.find((l) => l.includes("id-bolt")));
		expect(bolt).toMatchObject({
			status: "authentic",
			foil: true,
			owner: "ian",
		});
		expect(bolt.proxy_style).toBeUndefined();
		expect(bolt.uncertain).toBeUndefined();
		expect(lines.some((l) => l.includes("id-archon"))).toBe(true);
		expect(readPending()).toBe("");
		expect(stdout).toContain(`- ${stableLine(spot)}\n`);
		expect(stdout).toContain(`+ ${stableLine(bolt)}\n`);
		expect(stdout).toContain(
			"ledger(pending-install): Lightning Bolt [m10 #146]\n\nId: id-bolt\nOwner: ian\n",
		);
	});

	it("inserts fresh, in deterministic order, when the cube has no placeholder", async () => {
		const client = stubClient();
		seed([archonLine()], [verifiedLine()]);
		const { code, stdout } = await run(
			["pending", "install", "id-bolt"],
			client,
		);
		expect(code).toBe(0);
		const lines = readCube()
			.split("\n")
			.filter((l) => l !== "");
		expect(lines).toHaveLength(2);
		// (color_category, name) order: b (Archon) before r (Lightning Bolt)
		expect(lines[0]).toContain("id-archon");
		expect(lines[1]).toContain("id-bolt");
		expect(readPending()).toBe("");
		expect(stdout).toContain("+ ");
		expect(stdout).not.toContain("- ");
	});

	it("refuses an uncertain line without --force (G5, exit 3) and installs with it", async () => {
		const client = stubClient();
		seed([placeholder()], [pendingLine()]);
		const refusal = await run(["pending", "install", "id-bolt"], client);
		expect(refusal.code).toBe(3);
		expect(refusal.stderr).toContain("[G5 lifecycle]");
		expect(refusal.stderr).toContain("still uncertain");
		expect(readCube()).toBe(serializeLedger([placeholder()]));
		expect(readPending()).toBe(serializeLedger([pendingLine()]));
		const forced = await run(
			["pending", "install", "id-bolt", "--force"],
			client,
		);
		expect(forced.code).toBe(0);
		const bolt = JSON.parse(readCube().trim());
		expect(bolt.uncertain).toBe(true); // installed as last edited
		expect(readPending()).toBe("");
	});

	it("exits 3 (G5) when the cube already holds the id as authentic", async () => {
		const client = stubClient();
		seed([cubeLine()], [verifiedLine()]);
		const beforeCube = readCube();
		const beforePending = readPending();
		const { code, stderr } = await run(
			["pending", "install", "id-bolt"],
			client,
		);
		expect(code).toBe(3);
		expect(stderr).toContain("[G5 lifecycle]");
		expect(stderr).toContain("already in cube.jsonl as authentic");
		expect(readCube()).toBe(beforeCube);
		expect(readPending()).toBe(beforePending);
	});

	it("a forced gate failure during install leaves BOTH files byte-identical and no temps behind", async () => {
		const client = stubClient();
		const imagesDir = mkdtempSync(join(tmpdir(), "ledger-images-"));
		const upgrade = verifiedLine({ image: "images/missing.jpg" });
		seed([placeholder()], [upgrade]);
		const beforeCube = readCube();
		const beforePending = readPending();
		const { code, stderr } = await run(
			["pending", "install", "id-bolt"],
			client,
			{ imagesDir },
		);
		expect(code).toBe(2);
		expect(stderr).toContain("[G8 image override exists]");
		expect(readCube()).toBe(beforeCube);
		expect(readPending()).toBe(beforePending);
		expect(readdirSync(dir).some((f) => f.startsWith("."))).toBe(false);
		rmSync(imagesDir, { recursive: true, force: true });
	});
});

// ---------------------------------------------------------------------------
// pending list

describe("pending list", () => {
	it("count, --uncertain, --owner filters, and jsonl format", async () => {
		const client = stubClient();
		seed(
			[],
			[
				pendingLine(),
				verifiedLine({
					name: "Zuran Orb",
					scryfall_id: "id-zuran",
					set: "2ed",
					collector_number: "281",
					color_category: "colorless",
					mana_value: 0,
					mana_cost: "",
					rarity: "common",
					type_line: "Artifact",
					owner: "ryan",
				}),
			],
		);
		expect(
			(await run(["pending", "list", "--format", "count"], client)).stdout,
		).toBe("2\n");
		expect(
			(
				await run(
					["pending", "list", "--format", "count", "--uncertain"],
					client,
				)
			).stdout,
		).toBe("1\n");
		expect(
			(
				await run(
					["pending", "list", "--format", "count", "--owner", "ryan"],
					client,
				)
			).stdout,
		).toBe("1\n");
		const { stdout } = await run(
			["pending", "list", "--format", "jsonl"],
			client,
		);
		const lines = stdout.split("\n").filter((l) => l !== "");
		expect(lines).toHaveLength(2);
		expect(lines[0]).toBe(stableLine(JSON.parse(lines[0])));
		expect(stdout).toContain('"uncertain":true');
	});
});
