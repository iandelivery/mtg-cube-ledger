import { For, Show } from "solid-js";
import { MANA_SYMBOL_SVG } from "../lib/mana-symbols.generated";
import { cn } from "../lib/utils";

const symbolClass = "inline-block size-[0.95rem] align-[-0.15em]";

/** One face of a mana cost, e.g. "{2}{U}{U}" → Scryfall symbols. */
function FaceSymbols(props: { face: string }) {
	const tokens = () => props.face.match(/\{[^}]+\}/g) ?? [];
	return (
		<For each={tokens()}>
			{(tok) => {
				const s = tok.slice(1, -1);
				return (
					<Show
						when={MANA_SYMBOL_SVG[s.toLowerCase()]}
						fallback={
							<span class={cn("mana-pip mana-generic", symbolClass)} title={s}>
								{s}
							</span>
						}
					>
						<img
							src={MANA_SYMBOL_SVG[s.toLowerCase()]}
							alt=""
							title={s}
							loading="lazy"
							class={symbolClass}
						/>
					</Show>
				);
			}}
		</For>
	);
}

/**
 * Mana cost rendered as Scryfall's official circular symbols, fetched from
 * the symbology registry. Splits the Scryfall cost string on " // " for
 * multi-face cards. Unknown tokens fall back to a plain pip.
 *
 * The wrapper stays a plain inline box so its line-box strut carries the
 * surrounding font's real text baseline; the symbols pin to the font's
 * ascent (align-text-top). A flex wrapper would report the image's bottom
 * edge as its baseline and lift the symbols above the row text. When the
 * wrapper itself lands in a flex row (detail drawer) self-center applies.
 */
export function ManaPips(props: { cost: string }) {
	return (
		<Show
			when={props.cost !== ""}
			fallback={<span class="text-muted-foreground">—</span>}
		>
			<span
				class="inline self-center whitespace-nowrap space-x-0.5"
				role="img"
				aria-label={`Mana cost ${props.cost.replaceAll("{", "").replaceAll("}", "")}`}
			>
				<For each={props.cost.split(" // ")}>
					{(face, i) => (
						<>
							<Show when={i() > 0}>
								<span class="px-0.5 text-xs text-muted-foreground">{"//"}</span>
							</Show>
							<FaceSymbols face={face} />
						</>
					)}
				</For>
			</span>
		</Show>
	);
}
