// Behavior tests for the cube CRUD CLI. Every test drives cubeMain() —
// the same surface the CLI wrapper calls — with a stubbed Scryfall client
// and a seeded ledger dir in tmp, then asserts on the exit code, the
// stdout/stderr text, and the file bytes the command left behind.
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cubeMain } from "../scripts/cube.mjs";
import { serializeLedger } from "../scripts/lib/schema.mjs";

// ---------------------------------------------------------------------------
// Fixtures

const sets = {
	m10: { name: "Magic 2010", icon_svg_uri: "https://example.com/m10.svg" },
	mh2: {
		name: "Modern Horizons 2",
		icon_svg_uri: "https://example.com/mh2.svg",
	},
	"2ed": {
		name: "Unlimited Edition",
		icon_svg_uri: "https://example.com/2ed.svg",
	},
	mom: {
		name: "March of the Machine",
		icon_svg_uri: "https://example.com/mom.svg",
	},
	neo: {
		name: "Kamigawa: Neon Dynasty",
		icon_svg_uri: "https://example.com/neo.svg",
	},
};

/** A Scryfall card object for the stub client. */
const card = (over = {}) => ({
	id: "id-bolt",
	name: "Lightning Bolt",
	lang: "en",
	set: "m10",
	collector_number: "146",
	cmc: 1,
	mana_cost: "{R}",
	colors: ["R"],
	type_line: "Instant",
	rarity: "common",
	finishes: ["nonfoil", "foil"],
	...over,
});

const STUB_CARDS = [
	card(),
	card({
		id: "id-archon",
		name: "Archon of Cruelty",
		set: "mh2",
		collector_number: "75",
		cmc: 8,
		mana_cost: "{6}{B}{B}",
		colors: ["B"],
		type_line: "Creature — Archon",
		rarity: "mythic",
		finishes: ["nonfoil"],
	}),
	card({
		id: "id-zuran",
		name: "Zuran Orb",
		set: "2ed",
		collector_number: "281",
		cmc: 0,
		mana_cost: "",
		colors: [],
		type_line: "Artifact",
		rarity: "common",
		finishes: ["nonfoil"],
	}),
	// Two Fblthp printings — the ambiguity fixture.
	card({
		id: "id-fblthp-mom",
		name: "Fblthp",
		set: "mom",
		collector_number: "435",
		cmc: 2,
		mana_cost: "{1}{U}",
		colors: ["U"],
		type_line: "Creature — Homunculus",
		rarity: "common",
		finishes: ["nonfoil"],
	}),
	card({
		id: "id-fblthp-2xm",
		name: "Fblthp",
		set: "mh2",
		collector_number: "296",
		cmc: 2,
		mana_cost: "{1}{U}",
		colors: ["U"],
		type_line: "Creature — Homunculus",
		rarity: "rare",
		finishes: ["nonfoil", "foil"],
	}),
	// The Japanese Lightning Bolt printing — the re-resolve fixture. The
	// stub prints it in the same set/number slot the stored line names.
	card({
		id: "id-bolt-ja",
		lang: "ja",
	}),
];

const cubeLine = (over = {}) => ({
	name: "Lightning Bolt",
	scryfall_id: "id-bolt",
	set: "m10",
	collector_number: "146",
	status: "authentic",
	language: "en",
	owner: "ian",
	color_category: "r",
	mana_value: 1,
	mana_cost: "{R}",
	rarity: "common",
	type_line: "Instant",
	...over,
});

const archonLine = () =>
	cubeLine({
		name: "Archon of Cruelty",
		scryfall_id: "id-archon",
		set: "mh2",
		collector_number: "75",
		status: "proxy",
		proxy_style: "faithful",
		color_category: "b",
		mana_value: 8,
		mana_cost: "{6}{B}{B}",
		rarity: "mythic",
		type_line: "Creature — Archon",
	});

/** A stub Scryfall client over a fixed card list, recording every call. */
function stubClient(cards = STUB_CARDS) {
	const calls = [];
	const shaped = (code, message) => {
		const err = new Error(message);
		err.gate = "G1";
		err.code = code;
		return err;
	};
	return {
		calls,
		async getCardByPrinting({ set, collectorNumber, lang = "en" }) {
			calls.push(["printing", set, collectorNumber, lang]);
			const hit = cards.find(
				(c) =>
					c.set === set &&
					c.collector_number === collectorNumber &&
					c.lang === lang,
			);
			if (!hit)
				throw shaped(
					"not_found",
					`no Scryfall card for ${set} ${collectorNumber} (${lang})`,
				);
			return hit;
		},
		async searchPrintings(name) {
			calls.push(["search", name]);
			return cards.filter((c) => c.name === name);
		},
		async getCardById(id) {
			calls.push(["id", id]);
			const hit = cards.find((c) => c.id === id);
			if (!hit) throw shaped("not_found", `no Scryfall card with id ${id}`);
			return hit;
		},
	};
}

let dir;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ledger-cli-"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const seed = (cube, pending = []) => {
	writeFileSync(join(dir, "cube.jsonl"), serializeLedger(cube));
	writeFileSync(join(dir, "pending.jsonl"), serializeLedger(pending));
	writeFileSync(join(dir, "sets.json"), JSON.stringify(sets, null, "\t"));
};
const readCube = () => readFileSync(join(dir, "cube.jsonl"), "utf8");

async function run(argv, client, opts = {}) {
	const stdout = [];
	const stderr = [];
	const code = await cubeMain({
		argv,
		ledgerDir: dir,
		client,
		...opts,
		out: (s) => stdout.push(s),
		err: (s) => stderr.push(s),
	});
	return { code, stdout: stdout.join(""), stderr: stderr.join("") };
}

// ---------------------------------------------------------------------------
// add

describe("cube add", () => {
	it("adds a unique bare name with derived fields from the resolved card", async () => {
		const client = stubClient();
		seed([archonLine()]);
		const { code, stdout } = await run(
			["add", "Zuran Orb", "--owner", "ian", "--yes"],
			client,
		);
		expect(code).toBe(0);
		const lines = readCube()
			.split("\n")
			.filter((l) => l !== "");
		expect(lines).toHaveLength(2);
		const zuran = JSON.parse(lines.find((l) => l.includes("id-zuran")));
		expect(zuran).toMatchObject({
			name: "Zuran Orb",
			set: "2ed",
			collector_number: "281",
			language: "en",
			color_category: "colorless",
			mana_value: 0,
			mana_cost: "",
			rarity: "common",
			type_line: "Artifact",
			status: "authentic",
			owner: "ian",
		});
		expect(stdout).toContain(
			`+ ${lines.find((l) => l.includes("id-zuran"))}\n`,
		);
		expect(stdout).toContain(
			"ledger(add): Zuran Orb [2ed #281]\n\nId: id-zuran\nOwner: ian\n",
		);
	});

	it("rejects an ambiguous bare name with a numbered candidate list, exit 1, no write", async () => {
		const client = stubClient();
		seed([cubeLine()]);
		const before = readCube();
		const { code, stderr } = await run(["add", "Fblthp", "--yes"], client);
		expect(code).toBe(1);
		expect(stderr).toContain(
			'error [G1 exact-print] 2 printings of "Fblthp" found — name resolution needs exactly one',
		);
		expect(stderr).toContain("1. Fblthp [mom #435] (en)");
		expect(stderr).toContain("2. Fblthp [mh2 #296] (en)");
		expect(stderr).toContain("--set SET --collector N --lang CODE");
		expect(readCube()).toBe(before);
	});

	it("adds with --set/--collector through the exact-print lookup", async () => {
		const client = stubClient();
		seed([]);
		const { code, stdout } = await run(
			[
				"add",
				"whatever",
				"--set",
				"m10",
				"--collector",
				"146",
				"--owner",
				"kate",
			],
			client,
		);
		expect(code).toBe(0);
		expect(client.calls).toEqual([["printing", "m10", "146", "en"]]);
		expect(stdout).toContain(
			"ledger(add): Lightning Bolt [m10 #146]\n\nId: id-bolt\nOwner: kate\n",
		);
	});

	it("adds with --id by fetching the card directly", async () => {
		const client = stubClient();
		seed([]);
		const { code, stdout } = await run(
			["add", "whatever", "--id", "id-zuran", "--yes"],
			client,
		);
		expect(code).toBe(0);
		expect(client.calls).toEqual([["id", "id-zuran"]]);
		expect(stdout).toContain("ledger(add): Zuran Orb [2ed #281]");
	});

	it("resolves a bare name against --lang when printings differ", async () => {
		const client = stubClient();
		seed([]);
		const { code, stdout } = await run(
			["add", "Lightning Bolt", "--lang", "ja", "--yes"],
			client,
		);
		expect(code).toBe(0);
		expect(stdout).toContain('"language":"ja"');
		expect(stdout).toContain("Id: id-bolt-ja");
	});

	it("exits 3 (G4 singleton) when the id is already in cube.jsonl", async () => {
		const client = stubClient();
		seed([cubeLine()]);
		const before = readCube();
		const { code, stderr } = await run(
			["add", "x", "--id", "id-bolt", "--yes"],
			client,
		);
		expect(code).toBe(3);
		expect(stderr).toContain("[G4 singleton]");
		expect(stderr).toContain("duplicate scryfall_id id-bolt");
		expect(readCube()).toBe(before);
	});

	it("refuses --status proxy without --proxy-style before any network call", async () => {
		const client = stubClient();
		seed([]);
		const { code, stderr } = await run(
			["add", "Lightning Bolt", "--status", "proxy", "--yes"],
			client,
		);
		expect(code).toBe(2);
		expect(stderr).toContain(
			"error [G3 schema] --status proxy requires --proxy-style in the same command",
		);
		expect(client.calls).toEqual([]);
	});

	it("refuses --foil on a printing with no foil finish (G2)", async () => {
		const client = stubClient();
		seed([]);
		const { code, stderr } = await run(
			["add", "Zuran Orb", "--foil", "--yes"],
			client,
		);
		expect(code).toBe(2);
		expect(stderr).toContain("[G2 derived fields]");
		expect(stderr).toContain("finishes nonfoil");
	});

	it("exits 2 (G6) when the resolved set is missing from sets.json", async () => {
		const client = stubClient([card({ set: "zzz", collector_number: "1" })]);
		seed([]);
		const { code, stderr } = await run(
			["add", "whatever", "--set", "zzz", "--collector", "1"],
			client,
		);
		expect(code).toBe(2);
		expect(stderr).toContain("[G6 set catalog]");
		expect(stderr).toContain('run "cube update-sets"');
	});
});

// ---------------------------------------------------------------------------
// edit

describe("cube edit", () => {
	it("flips to proxy with a style in the same command", async () => {
		const client = stubClient();
		seed([cubeLine(), archonLine()]);
		const { code, stdout } = await run(
			["edit", "id-bolt", "--status", "proxy", "--proxy-style", "faithful"],
			client,
		);
		expect(code).toBe(0);
		const bolt = JSON.parse(
			readCube()
				.split("\n")
				.find((l) => l.includes("id-bolt")),
		);
		expect(bolt.status).toBe("proxy");
		expect(bolt.proxy_style).toBe("faithful");
		expect(stdout).toContain(
			"~ proxy_style: (unset) → faithful, status: authentic → proxy",
		);
		// Owner unchanged — no Owner trailer.
		expect(stdout).toContain(
			"ledger(edit): Lightning Bolt [m10 #146]\n\nId: id-bolt\n",
		);
		expect(stdout).not.toContain("Owner: ");
	});

	it("flips to authentic and drops the stored proxy_style", async () => {
		const client = stubClient();
		seed([archonLine()]);
		const { code } = await run(
			["edit", "Archon of Cruelty", "--status", "authentic"],
			client,
		);
		expect(code).toBe(0);
		const archon = JSON.parse(readCube().trim());
		expect(archon.status).toBe("authentic");
		expect(archon.proxy_style).toBeUndefined();
	});

	it("re-derives mana_cost from the resolved card on every edit", async () => {
		const client = stubClient();
		seed([cubeLine({ mana_cost: "{1}{R}", mana_value: 2 })]);
		const { code, stdout } = await run(
			["edit", "id-bolt", "--notes", "re-derived"],
			client,
		);
		expect(code).toBe(0);
		const bolt = JSON.parse(
			readCube()
				.split("\n")
				.find((l) => l.includes("id-bolt")),
		);
		expect(bolt.mana_cost).toBe("{R}");
		expect(bolt.mana_value).toBe(1);
		expect(bolt.notes).toBe("re-derived");
		expect(stdout).toContain(
			"~ mana_cost: {1}{R} → {R}, mana_value: 2 → 1, notes: (unset) → re-derived",
		);
	});

	it("re-resolves the printing on --lang and adopts the new printing's id", async () => {
		const client = stubClient();
		seed([cubeLine()]);
		const { code, stdout } = await run(
			["edit", "id-bolt", "--lang", "ja"],
			client,
		);
		expect(code).toBe(0);
		expect(client.calls).toEqual([["printing", "m10", "146", "ja"]]);
		const bolt = JSON.parse(
			readCube()
				.split("\n")
				.find((l) => l.includes("id-bolt-ja")),
		);
		expect(bolt.language).toBe("ja");
		expect(stdout).toContain("Id: id-bolt-ja");
	});

	it("refuses --proxy-style when the line does not end proxy", async () => {
		const client = stubClient();
		seed([cubeLine()]);
		const before = readCube();
		const { code, stderr } = await run(
			["edit", "id-bolt", "--proxy-style", "custom"],
			client,
		);
		expect(code).toBe(2);
		expect(stderr).toContain(
			"error [G3 schema] --proxy-style requires --status proxy — the line does not end proxy",
		);
		expect(readCube()).toBe(before);
	});

	it("allows --proxy-style without --status on a line already proxy", async () => {
		const client = stubClient();
		seed([archonLine()]);
		const { code } = await run(
			["edit", "id-archon", "--proxy-style", "custom"],
			client,
		);
		expect(code).toBe(0);
		const archon = JSON.parse(readCube().trim());
		expect(archon.proxy_style).toBe("custom");
	});

	it("lists cube candidates when a name matches several lines", async () => {
		const client = stubClient();
		seed([
			cubeLine(),
			cubeLine({
				scryfall_id: "id-bolt-2ed",
				set: "2ed",
				collector_number: "281",
			}),
		]);
		const before = readCube();
		const { code, stderr } = await run(
			["edit", "Lightning Bolt", "--notes", "x"],
			client,
		);
		expect(code).toBe(1);
		expect(stderr).toContain('2 cube lines match "Lightning Bolt"');
		expect(stderr).toContain("1. Lightning Bolt [m10 #146] (en) id-bolt");
		expect(stderr).toContain("2. Lightning Bolt [2ed #281] (en) id-bolt-2ed");
		expect(readCube()).toBe(before);
	});
});

// ---------------------------------------------------------------------------
// remove

describe("cube remove", () => {
	it("removes by id with --yes and prints the removal commit", async () => {
		const client = stubClient();
		seed([cubeLine(), archonLine()]);
		const { code, stdout } = await run(["remove", "id-bolt", "--yes"], client);
		expect(code).toBe(0);
		expect(client.calls).toEqual([]); // no network on remove
		expect(readCube()).not.toContain("id-bolt");
		expect(readCube()).toContain("id-archon");
		expect(stdout).toContain(
			"ledger(remove): Lightning Bolt [m10 #146]\n\nId: id-bolt\n",
		);
		expect(stdout).not.toContain("Owner: ");
	});

	it("warns but proceeds when the id waits in pending.jsonl", async () => {
		const client = stubClient();
		const pending = cubeLine({
			name: "Lightning Bolt",
			scryfall_id: "id-bolt",
			uncertain: true,
		});
		seed([cubeLine()], [pending]);
		const { code, stdout } = await run(["remove", "id-bolt", "--yes"], client);
		expect(code).toBe(0);
		expect(stdout).toContain(
			"warning: Lightning Bolt also exists in pending.jsonl (upgrade state) — the pending line survives; it will insert fresh at install",
		);
		expect(readCube()).toBe("");
		expect(readFileSync(join(dir, "pending.jsonl"), "utf8")).toBe(
			serializeLedger([pending]),
		);
	});

	it("refuses to remove without --yes", async () => {
		const client = stubClient();
		seed([cubeLine()]);
		const before = readCube();
		const { code, stderr } = await run(["remove", "id-bolt"], client);
		expect(code).toBe(2);
		expect(stderr).toContain("cube remove requires --yes (destructive)");
		expect(stderr).toContain("would remove: Lightning Bolt [m10 #146] (en)");
		expect(readCube()).toBe(before);
	});
});

// ---------------------------------------------------------------------------
// list

describe("cube list", () => {
	const fixture = [
		cubeLine(),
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
			owner: "kate",
			uncertain: true,
		}),
	];

	it("count prints the number of matching lines", async () => {
		const client = stubClient();
		seed(fixture);
		expect((await run(["list", "--format", "count"], client)).stdout).toBe(
			"3\n",
		);
		expect(
			(await run(["list", "--format", "count", "--owner", "kate"], client))
				.stdout,
		).toBe("1\n");
		expect(
			(await run(["list", "--format", "count", "--status", "proxy"], client))
				.stdout,
		).toBe("1\n");
		expect(
			(await run(["list", "--format", "count", "--uncertain"], client)).stdout,
		).toBe("1\n");
		expect(
			(await run(["list", "--format", "count", "--color", "lands"], client))
				.stdout,
		).toBe("0\n");
	});

	it("jsonl emits one ledger-schema line per card", async () => {
		const client = stubClient();
		seed(fixture);
		const { stdout } = await run(
			["list", "--format", "jsonl", "--set", "2ed"],
			client,
		);
		const lines = stdout.split("\n").filter((l) => l !== "");
		expect(lines).toHaveLength(1);
		const parsed = JSON.parse(lines[0]);
		expect(parsed.scryfall_id).toBe("id-zuran");
		expect(Object.keys(parsed)).toEqual([...Object.keys(parsed)].sort());
		expect(lines[0]).toBe(stableLine(parsed));
	});

	it("table prints name, set#cn, status, lang, owner columns", async () => {
		const client = stubClient();
		seed(fixture);
		const { stdout } = await run(["list"], client);
		const lines = stdout.split("\n");
		expect(lines[0]).toContain("name");
		expect(lines[0]).toContain("set#cn");
		expect(lines[0]).toContain("status");
		expect(lines[0]).toContain("lang");
		expect(lines[0]).toContain("owner");
		expect(stdout).toContain("m10 #146");
		expect(stdout).toContain("authentic");
		expect(stdout).toContain("kate");
	});

	it("rejects an unknown --format", async () => {
		const client = stubClient();
		seed(fixture);
		const { code, stderr } = await run(["list", "--format", "csv"], client);
		expect(code).toBe(2);
		expect(stderr).toContain("--format takes table, count, or jsonl");
	});
});

// ---------------------------------------------------------------------------
// Atomicity, network, and the CLI wrapper

describe("atomic write behavior", () => {
	it("a gate failure leaves cube.jsonl byte-identical and no temp file behind", async () => {
		const client = stubClient();
		seed([cubeLine()]);
		const imagesDir = mkdtempSync(join(tmpdir(), "ledger-images-"));
		const before = readCube();
		const { code, stderr } = await run(
			["edit", "id-bolt", "--image", "images/missing.jpg"],
			client,
			{ imagesDir },
		);
		expect(code).toBe(2);
		expect(stderr).toContain("[G8 image override exists]");
		expect(readCube()).toBe(before);
		expect(readdirSync(dir).some((f) => f.startsWith(".cube.jsonl.tmp"))).toBe(
			false,
		);
		rmSync(imagesDir, { recursive: true, force: true });
	});

	it("the resolution failure path never creates a temp file either", async () => {
		const client = stubClient();
		seed([cubeLine()]);
		const before = readCube();
		const { code } = await run(
			["add", "whatever", "--set", "mh2", "--collector", "999"],
			client,
		);
		expect(code).toBe(1);
		expect(readCube()).toBe(before);
		expect(existsSync(join(dir, ".cube.jsonl.tmp"))).toBe(false);
	});
});

describe("network failures", () => {
	it("exit 4 when the client reports a network error", async () => {
		const client = stubClient([]);
		client.getCardByPrinting = async () => {
			const err = new Error("fetch failed");
			err.gate = "G1";
			err.code = "network";
			throw err;
		};
		seed([]);
		const { code, stderr } = await run(
			["add", "whatever", "--set", "m10", "--collector", "146"],
			client,
		);
		expect(code).toBe(4);
		expect(stderr).toContain("[G1 exact-print] fetch failed");
	});
});

describe("CLI wrapper", () => {
	it("honors LEDGER_DIR from the environment without any network call", () => {
		seed([cubeLine(), archonLine()]);
		const cli = fileURLToPath(new URL("../scripts/cube.mjs", import.meta.url));
		const stdout = execFileSync(
			process.execPath,
			[cli, "list", "--format", "count", "--status", "proxy"],
			{ env: { ...process.env, LEDGER_DIR: dir }, encoding: "utf8" },
		);
		expect(stdout.trim()).toBe("1");
	});
});

/** Sorted-key compact JSON, the ledger's line serialization. */
function stableLine(line) {
	const out = {};
	for (const k of Object.keys(line).sort()) out[k] = line[k];
	return JSON.stringify(out);
}
