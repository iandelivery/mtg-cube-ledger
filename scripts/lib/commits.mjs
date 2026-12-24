// Shared grammar for ledger commit messages (docs/workflow.md § Commit
// format). The linter and the history generator both import this module,
// so the grammar has one definition and cannot drift.
//
// Subject:  ledger(<action>): <Card Name> [<set> #<collector>][; <summary>]
//           the bracket part is mandatory on card actions and must be
//           absent on update-sets/audit/import, which summarize instead.
//           workflow.md's examples write the bracket bare (`[tor 51]`), so
//           the `#` is accepted on input and omitted on output.
// Trailers: `Key: value` lines in the body tail — Id, Owner, Reason,
//           Count, and repeated Card lines. A plain line directly after a
//           trailer folds into that trailer's value (wrapped values).
// Failure:  parseCommitMessage returns { error: [{ rule, message }] } with
//           one tagged issue per violation; success carries no error key.

/** The lifecycle actions allowed as the commit scope. */
export const ACTIONS = Object.freeze([
	"add",
	"edit",
	"remove",
	"pending-add",
	"pending-edit",
	"pending-verify",
	"pending-reject",
	"pending-install",
	"update-sets",
	"audit",
	"import",
]);

/** Actions whose subject has no single card, so no `[set #cn]` bracket. */
export const NO_CARD_ACTIONS = Object.freeze([
	"update-sets",
	"audit",
	"import",
]);

/** The only legal trailer keys, in canonical output order. */
export const TRAILER_KEYS = Object.freeze([
	"Id",
	"Owner",
	"Reason",
	"Count",
	"Card",
]);

const SUBJECT_RE =
	/^(?<type>[A-Za-z][A-Za-z0-9-]*)\((?<scope>[^()]*)\): (?<rest>.*)$/;
const CARD_RE = /^(?<name>.+?) \[(?<content>[^[\]]+)\](?:; (?<summary>.+))?$/;
const BRACKET_RE = /^(?<set>.+?) (?<cn>\S+)$/;
const TRAILER_RE = /^(?<key>Id|Owner|Reason|Count|Card):(?: (?<value>.*))?$/;
const KEY_SHAPED_RE = /^[A-Za-z][A-Za-z0-9-]*:(?: |$)/;
const COUNT_RE = /^\d+$/;

/** Drop `#` comment lines, the ones git itself strips after the hook. */
function stripComments(text) {
	return text
		.split("\n")
		.filter((line) => !/^#/.test(line))
		.join("\n");
}

/** The single-issue failure shape for problems in the subject line. */
function subjectError(rule, message) {
	return { error: [{ rule, message }] };
}

/**
 * Bracket content → { set, collectorNumber }, or null. The grammar spells
 * it `[<set> #<collector>]`; workflow.md's own examples write the bare
 * `[tor 51]` form, so the hash is accepted but not required.
 */
function parseBracket(content) {
	const m = BRACKET_RE.exec(content.trim());
	if (!m) return null;
	const set = m.groups.set.trim();
	const collectorNumber = m.groups.cn.replace(/^#/, "");
	return set !== "" && collectorNumber !== "" ? { set, collectorNumber } : null;
}

/** `Name [set #cn]` text → { name, set, collectorNumber }, or null. */
function parseCardText(text) {
	const m = CARD_RE.exec(text.trim());
	if (!m) return null;
	const parts = parseBracket(m.groups.content);
	return (
		parts && {
			name: m.groups.name.trim(),
			set: parts.set,
			collectorNumber: parts.collectorNumber,
		}
	);
}

/**
 * Parse one commit message (subject, optional body, optional trailers).
 * Returns { type, action, card, summary, body, trailers } on success, or
 * { error: [{ rule, message }] } on any violation. `card` is the single
 * subject card or null; `summary` is the subject text after "; " (card
 * actions) or the whole subject text (cardless actions); `trailers` holds
 * id/owner/reason strings, a count number, and a cards array, each present
 * only when the message carries it.
 */
export function parseCommitMessage(message) {
	const errors = [];
	const lines = stripComments(String(message)).split("\n");
	const subject = lines[0] ?? "";
	const sm = SUBJECT_RE.exec(subject);
	if (!sm)
		return subjectError(
			"bad-subject",
			`subject does not match "type(scope): subject": "${subject}"`,
		);
	if (sm.groups.type !== "ledger")
		return subjectError(
			"unknown-type",
			`commit type must be "ledger", got "${sm.groups.type}"`,
		);
	const action = sm.groups.scope;
	if (!ACTIONS.includes(action))
		return subjectError(
			"unknown-scope",
			`unknown action "${action}"; allowed: ${ACTIONS.join(", ")}`,
		);

	const rest = sm.groups.rest;
	const cardless = NO_CARD_ACTIONS.includes(action);
	let card = null;
	let summary = null;
	if (cardless) {
		summary = rest.trim();
		if (summary === "")
			fail(
				errors,
				"bad-subject",
				`subject after "ledger(${action}):" is empty; add a short summary`,
			);
	} else {
		const cm = CARD_RE.exec(rest);
		if (!cm) {
			if (rest.trim() === "")
				fail(
					errors,
					"bad-subject",
					`subject after "ledger(${action}):" is empty; expected "Card Name [set #cn]"`,
				);
			else if (/\[[^[\]]*\]/.test(rest))
				fail(
					errors,
					"bad-subject",
					`subject does not match "Card Name [set #cn]; summary": "${rest}"`,
				);
			else
				fail(
					errors,
					"missing-bracket",
					`subject must name the printing as "[<set> #<collector>]": "${rest}"`,
				);
		} else {
			card = parseCardText(rest);
			if (card) summary = cm.groups.summary ?? null;
			else
				fail(
					errors,
					"bad-subject",
					`subject does not match "Card Name [set #cn]; summary": "${rest}"`,
				);
		}
	}

	// The trailer block is the body's final paragraph, counted only when
	// its first line is `Key: value` shaped. Plain lines after a trailer
	// are wrapped continuations and fold into that trailer's value.
	const bodyLines = lines.slice(1);
	while (bodyLines.at(-1) === "") bodyLines.pop();
	let tailStart = 0;
	for (let i = bodyLines.length - 1; i >= 0; i--) {
		if (bodyLines[i] === "") {
			tailStart = i + 1;
			break;
		}
	}
	const tail = bodyLines.slice(tailStart);
	const hasTrailers = tail.length > 0 && KEY_SHAPED_RE.test(tail[0]);
	const rawTrailers = [];
	if (hasTrailers) {
		for (const line of tail) {
			const tm = TRAILER_RE.exec(line);
			if (tm)
				rawTrailers.push({ key: tm.groups.key, value: tm.groups.value ?? "" });
			else if (KEY_SHAPED_RE.test(line))
				fail(
					errors,
					"unknown-trailer",
					`unknown trailer key in "${line}"; allowed: ${TRAILER_KEYS.join(", ")}`,
				);
			else if (rawTrailers.length > 0) rawTrailers.at(-1).value += ` ${line}`;
		}
	}
	const preLines = hasTrailers
		? bodyLines.slice(0, tailStart === 0 ? 0 : tailStart - 1)
		: bodyLines;
	while (preLines[0] === "") preLines.shift();
	while (preLines.at(-1) === "") preLines.pop();
	const body = preLines.join("\n");

	// Fold the raw trailer lines into typed fields. Id/Owner/Reason keep
	// only non-empty values, so a bare `Id:` fails the mandatory checks.
	const trailers = {};
	const cardValues = [];
	let countValue;
	for (const { key, value } of rawTrailers) {
		if (key === "Card") cardValues.push(value);
		else if (key === "Count") countValue = value;
		else if (value.trim() !== "") trailers[key.toLowerCase()] = value;
	}
	const hasCountLine = countValue !== undefined;
	if (hasCountLine) {
		if (COUNT_RE.test(countValue)) trailers.count = Number(countValue);
		else
			fail(
				errors,
				"bad-count",
				`Count must be an integer, got "${countValue}"`,
			);
	}
	if (cardValues.length > 0) {
		const cards = [];
		for (const value of cardValues) {
			const cardLine = parseCardText(value);
			if (cardLine) cards.push(cardLine);
			else
				fail(
					errors,
					"bad-card-line",
					`Card line must be "Name [set #collector]", got "${value}"`,
				);
		}
		if (cards.length > 0) trailers.cards = cards;
	}

	// Per-action requirements (docs/workflow.md § Commit format).
	if (!cardless && trailers.id === undefined)
		fail(
			errors,
			"missing-id",
			`Id: trailer naming the card is mandatory on ${action}`,
		);
	if (action === "pending-reject" && trailers.reason === undefined)
		fail(
			errors,
			"missing-reason",
			"Reason: trailer is mandatory on pending-reject",
		);
	if (action === "import") {
		if (!hasCountLine)
			fail(errors, "missing-count", "Count: trailer is mandatory on import");
		if (cardValues.length === 0)
			fail(errors, "missing-cards", "import needs at least one Card: line");
	}

	if (errors.length > 0) return { error: errors };
	return { type: "ledger", action, card, summary, body, trailers };
}

function fail(errors, rule, message) {
	errors.push({ rule, message });
}

/**
 * Render a parsed commit back to its canonical message, with a trailing
 * newline. parse(serialize(parse(m))) always equals the first parse; the
 * bytes are canonical, so wrapped trailer values come back on one line.
 */
export function serializeCommitMessage(parsed) {
	if (!parsed || parsed.error !== undefined)
		throw new TypeError(
			"serializeCommitMessage needs a parsed commit, not a failure",
		);
	const { action, card, summary, body, trailers } = parsed;
	// Canonical bracket form matches workflow.md's examples: `[tor 51]`.
	const subject = card
		? `ledger(${action}): ${card.name} [${card.set} ${card.collectorNumber}]${summary ? `; ${summary}` : ""}`
		: `ledger(${action}): ${summary ?? ""}`;
	const lines = [subject];
	if (body !== "") lines.push("", body);
	const trailerLines = [];
	if (trailers.id !== undefined) trailerLines.push(`Id: ${trailers.id}`);
	if (trailers.owner !== undefined)
		trailerLines.push(`Owner: ${trailers.owner}`);
	if (trailers.reason !== undefined)
		trailerLines.push(`Reason: ${trailers.reason}`);
	if (trailers.count !== undefined)
		trailerLines.push(`Count: ${trailers.count}`);
	for (const c of trailers.cards ?? [])
		trailerLines.push(`Card: ${c.name} [${c.set} ${c.collectorNumber}]`);
	if (trailerLines.length > 0) lines.push("", ...trailerLines);
	return `${lines.join("\n")}\n`;
}
