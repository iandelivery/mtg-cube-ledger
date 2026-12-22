import { For, Show } from "solid-js";
import { cn } from "../lib/utils";

const FACE_COLOR: Record<string, string> = {
	W: "#f5f4f0",
	U: "#3b6ea5",
	B: "#302b26",
	R: "#c04a2a",
	G: "#4f8f47",
};

const pipClass = (symbol: string): string => {
	if (symbol.length === 1 && FACE_COLOR[symbol])
		return `mana-pip mana-${symbol.toLowerCase()}`;
	return "mana-pip mana-generic";
};

const hybridStyle = (symbol: string): string => {
	const [a, b] = symbol.split("/");
	const ca = FACE_COLOR[a] ?? "#8a8378";
	const cb = FACE_COLOR[b] ?? "#8a8378";
	return `background: linear-gradient(135deg, ${ca} 50%, ${cb} 50%);`;
};

/** One face of a mana cost, e.g. "{2}{U}{U}" → pips. */
function FacePips(props: { face: string }) {
	const tokens = () => props.face.match(/\{[^}]+\}/g) ?? [];
	return (
		<For each={tokens()}>
			{(tok) => {
				const s = tok.slice(1, -1);
				const hybrid = s.includes("/");
				return (
					<Show
						when={hybrid}
						fallback={
							<span class={pipClass(s)} title={s}>
								{s}
							</span>
						}
					>
						<span class={cn("mana-pip")} style={hybridStyle(s)} title={s} />
					</Show>
				);
			}}
		</For>
	);
}

/**
 * Mana cost rendered as pip symbols, Moxfield/Scryfall style. Splits the
 * Scryfall cost string on " // " for multi-face cards.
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
							<FacePips face={face} />
						</>
					)}
				</For>
			</span>
		</Show>
	);
}
