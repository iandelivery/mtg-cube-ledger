// Scryfall API client with the discipline workflow.md § Scryfall API
// discipline pins:
//   - identity headers on every call (the API answers 400 without them)
//   - sequential rate limiting: at least 100 ms between request starts,
//     so callers must run lookups sequentially (the CLI does)
//   - HTTPS_PROXY honored: bare fetch ignores it, so on a fetch failure the
//     request retries once through curl, which reads the proxy env natively
//     (the pattern proven in scripts/generate-mana-symbols.mjs)
//   - failures are loud structured errors ({gate, code, message, hint}) —
//     no silent fallbacks, no stale data
import { spawnSync } from "node:child_process";

const API_BASE = "https://api.scryfall.com";
const HEADERS = {
	"User-Agent": "mtg-cube-ledger/0.1",
	Accept: "application/json",
};
const RATE_LIMIT_MS = 100;
const TIMEOUT_MS = 15000;

let lastRequestAt = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function rateLimitWait() {
	const wait = lastRequestAt + RATE_LIMIT_MS - Date.now();
	if (wait > 0) await sleep(wait);
	lastRequestAt = Date.now();
}

/** A loud, structured Scryfall failure carrying the resolution gate tag. */
function scryfallError(code, message, hint) {
	const err = new Error(message);
	err.gate = "G1";
	err.code = code;
	if (hint !== undefined) err.hint = hint;
	return err;
}

// curl without -f: HTTP error statuses must reach us as statuses (a 404
// from an exact-print lookup is a real answer, not a network failure),
// so the status travels as the last line of stdout.
function fetchViaCurl(url, nodeError) {
	const r = spawnSync(
		"curl",
		[
			"-sS",
			"--max-time",
			"30",
			"-w",
			"\n%{http_code}",
			"-H",
			`User-Agent: ${HEADERS["User-Agent"]}`,
			"-H",
			`Accept: ${HEADERS.Accept}`,
			url,
		],
		{ encoding: "utf8" },
	);
	if (r.error || r.status !== 0 || r.stdout === "") {
		throw scryfallError(
			"network",
			`fetch failed (${nodeError?.message ?? "unknown error"}) and the curl fallback failed (curl exit ${r.status}): ${r.stderr}`,
			"check the network, or set HTTPS_PROXY if api.scryfall.com needs a proxy",
		);
	}
	const splitAt = r.stdout.lastIndexOf("\n");
	return {
		status: Number.parseInt(r.stdout.slice(splitAt + 1), 10),
		text: r.stdout.slice(0, splitAt),
	};
}

function parseResponse(url, status, text) {
	let body = null;
	try {
		body = JSON.parse(text);
	} catch {
		// fall through — handled below as a bad response
	}
	if (status >= 200 && status < 300) {
		if (body === null)
			throw scryfallError(
				"bad_response",
				`Scryfall returned non-JSON for ${url}`,
			);
		return body;
	}
	const code = body?.code ?? `http_${status}`;
	const details = body?.details ? `: ${body.details}` : "";
	throw scryfallError(code, `Scryfall ${status} for ${url}${details}`);
}

async function apiGet(path) {
	const url = `${API_BASE}${path}`;
	await rateLimitWait();
	try {
		const res = await fetch(url, {
			headers: HEADERS,
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		return parseResponse(url, res.status, await res.text());
	} catch (err) {
		if (err.gate === "G1") throw err; // an HTTP status we already shaped
		const { status, text } = fetchViaCurl(url, err);
		return parseResponse(url, status, text);
	}
}

/**
 * Exact-print lookup (G1): the one card for set + collector_number +
 * language (GET /cards/{set}/{collector_number}/{lang}). Throws code
 * "not_found" with a human message when the printing does not exist.
 */
export async function getCardByPrinting({ set, collectorNumber, lang = "en" }) {
	const path = `/cards/${set}/${collectorNumber}/${lang}`;
	try {
		return await apiGet(path);
	} catch (err) {
		if (err.code !== "not_found") throw err;
		throw scryfallError(
			"not_found",
			`no Scryfall card for ${set} ${collectorNumber} (${lang})`,
			"check set code, collector number, and language against scryfall.com",
		);
	}
}

/**
 * One card by scryfall_id: GET /cards/{id}. Throws a structured not_found
 * error when the id does not exist.
 */
export async function getCardById(id) {
	try {
		return await apiGet(`/cards/${id}`);
	} catch (err) {
		if (err.code !== "not_found") throw err;
		throw scryfallError(
			"not_found",
			`no Scryfall card with id ${id}`,
			"check the id against the card's scryfall.com URL",
		);
	}
}

/**
 * All printings of a card by canonical name: GET
 * /cards/search?q=!"name"&unique=prints. Zero matches returns [] — the
 * caller decides whether that is an error. Throws structured errors
 * otherwise.
 */
export async function searchPrintings(name) {
	const query = encodeURIComponent(`!"${name}"`);
	try {
		const body = await apiGet(`/cards/search?q=${query}&unique=prints`);
		return body.data ?? [];
	} catch (err) {
		if (err.code !== "not_found") throw err;
		return [];
	}
}
