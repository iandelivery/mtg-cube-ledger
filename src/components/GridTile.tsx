import { Collapsible } from "@kobalte/core/collapsible";
import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import Skeleton, { SkeletonTheme } from "solid-loading-skeleton";
import { displayImage } from "../lib/cube";
import { cn } from "../lib/utils";
import type { CardLine } from "../types";
import {
	LanguageBadge,
	OwnerBadge,
	StatusBadge,
	UncertainBadge,
} from "./Badge";
import { ChevronDown } from "./Icons";

const tileTrigger =
	"group relative block w-full overflow-hidden rounded-lg border border-border cursor-pointer text-left transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2";
const badgeStrip = "absolute inset-x-0 bottom-0 flex flex-wrap gap-1 p-1.5";
const cardRatio = "aspect-[488/680]";

export function GridTile(props: {
	card: CardLine;
	onSelect: (card: CardLine) => void;
}) {
	const [loaded, setLoaded] = createSignal(false);
	const markLoaded = () => setLoaded(true);
	return (
		<button
			type="button"
			class={cn(tileTrigger, "relative")}
			aria-label={`Details: ${props.card.name}`}
			onClick={() => props.onSelect(props.card)}
		>
			<div class={cn(cardRatio, "relative w-full")}>
				<Show when={!loaded()}>
					<Skeleton
						inline
						containerClassName="absolute inset-0 block"
						className="h-full w-full"
						borderRadius="0"
					/>
				</Show>
				<img
					src={displayImage(props.card, "small")}
					alt={props.card.name}
					loading="lazy"
					onLoad={markLoaded}
					onError={markLoaded}
					ref={(el) => {
						if (el.complete && el.naturalWidth > 0) markLoaded();
					}}
					class={cn(
						"absolute inset-0 block h-full w-full transition-opacity",
						loaded() ? "opacity-100" : "opacity-0",
					)}
				/>
			</div>
			<Show when={props.card.foil}>
				<div class="foil-overlay" aria-hidden="true" />
			</Show>
			<div class={badgeStrip}>
				<Show when={props.card.status === "proxy"}>
					<StatusBadge card={props.card} />
				</Show>
				<OwnerBadge card={props.card} />
				<LanguageBadge card={props.card} />
				<Show when={props.card.uncertain}>
					<UncertainBadge />
				</Show>
			</div>
		</button>
	);
}

/**
 * One collapsible color/type/... section on the Kobalte Collapsible
 * primitive: trigger is the header row, children render the body.
 */
export function SectionHeader(props: {
	label: string;
	count: number;
	children: JSX.Element;
}) {
	return (
		<Collapsible defaultOpen>
			<Collapsible.Trigger
				class="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left font-bold tracking-tight cursor-pointer transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
				aria-label={`Section ${props.label}`}
			>
				<ChevronDown class="inline-block size-4 -rotate-90 text-muted-foreground transition-transform group-data-[expanded]:rotate-0" />
				<span>{props.label}</span>
				<span class="text-sm font-normal text-muted-foreground">
					{props.count}
				</span>
			</Collapsible.Trigger>
			<Collapsible.Content>{props.children}</Collapsible.Content>
		</Collapsible>
	);
}

/** The image-grid rendering of one section's body. */
export function SectionBody(props: {
	cards: CardLine[];
	onSelect: (card: CardLine) => void;
}) {
	// Solid 2 throws when a context is read without a provider, and the
	// skeleton always reads its theme context — mount it per section.
	return (
		<SkeletonTheme>
			<div class="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(9rem,1fr))]">
				<For each={props.cards}>
					{(c) => <GridTile card={c} onSelect={props.onSelect} />}
				</For>
			</div>
		</SkeletonTheme>
	);
}
