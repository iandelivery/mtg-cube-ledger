import { For, Show } from "solid-js";
import { MANA_SYMBOL_SVG } from "../lib/mana-symbols.generated";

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
							<span class="mana-pip mana-generic" title={s}>
								{s}
							</span>
						}
					>
						<img
							src={MANA_SYMBOL_SVG[s.toLowerCase()]}
							alt=""
							title={s}
							loading="lazy"
							class="size-[0.95rem] shrink-0"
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
 */
export function ManaPips(props: { cost: string }) {
	return (
		<Show
			when={props.cost !== ""}
			fallback={<span class="text-muted-foreground">—</span>}
		>
			<span
				class="inline-flex items-center gap-0.5"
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
