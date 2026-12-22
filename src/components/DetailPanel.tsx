import { Dialog } from "@kobalte/core/dialog";
import { createSignal, Show } from "solid-js";
import Skeleton, { SkeletonTheme } from "solid-loading-skeleton";
import { displayImage } from "../lib/cube";
import { cn } from "../lib/utils";
import type { CardLine, SetInfo } from "../types";
import { StatusBadge, UncertainBadge } from "./Badge";
import { CloseX } from "./Icons";
import { ManaPips } from "./ManaPips";

const row = "flex items-baseline justify-between gap-2 text-sm";
const rowLabel = "text-muted-foreground";

/** Card art at the printing's 488x680 ratio: skeleton behind, reveal on load. */
function CardArt(props: { card: CardLine }) {
	const [loaded, setLoaded] = createSignal(false);
	const markLoaded = () => setLoaded(true);
	// The drawer renders outside any SkeletonTheme, so mount one here.
	return (
		<SkeletonTheme>
			<div class="relative aspect-[488/680] w-full overflow-hidden rounded-lg">
				<Show when={!loaded()}>
					<Skeleton
						inline
						containerClassName="absolute inset-0 block"
						className="h-full w-full"
						borderRadius="0"
					/>
				</Show>
				<img
					src={displayImage(props.card, "normal")}
					alt={props.card.name}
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
		</SkeletonTheme>
	);
}

function SetIcon(props: { set: string; sets: Record<string, SetInfo> }) {
	return (
		<span class="inline-flex items-center gap-1">
			<Show when={props.sets[props.set]?.icon_svg_uri}>
				{(uri) => (
					<img src={uri()} alt="" class="size-4 set-icon" loading="lazy" />
				)}
			</Show>
			<span class="uppercase">{props.set}</span>
		</span>
	);
}

/** The read-only detail panel content (spec § Per-card anatomy). */
export function DetailContent(props: {
	card: CardLine;
	sets: Record<string, SetInfo>;
}) {
	const c = () => props.card;
	return (
		<div class="flex flex-col gap-2">
			<div class="relative">
				<CardArt card={c()} />
				<Show when={c().foil}>
					<div class="foil-overlay rounded-lg" aria-hidden="true" />
				</Show>
			</div>
			<h3 class="flex items-center gap-1.5 text-base font-bold tracking-tight">
				{c().name}
				<Show when={c().uncertain}>
					<UncertainBadge />
				</Show>
			</h3>
			<div class={row}>
				<span class={rowLabel}>Mana cost</span>
				<ManaPips cost={c().mana_cost} />
			</div>
			<div class={row}>
				<span class={rowLabel}>Mana value</span>
				<span>{c().mana_value}</span>
			</div>
			<div class={row}>
				<span class={rowLabel}>Set</span>
				<span class="flex items-center gap-1">
					<SetIcon set={c().set} sets={props.sets} />
					<span class="text-muted-foreground">· #{c().collector_number}</span>
				</span>
			</div>
			<div class={row}>
				<span class={rowLabel}>Rarity</span>
				<span class="capitalize">{c().rarity}</span>
			</div>
			<div class="flex flex-col gap-0.5 text-sm">
				<span class={rowLabel}>Type</span>
				<span class="text-pretty">{c().type_line}</span>
			</div>
			<div class={row}>
				<span class={rowLabel}>Language</span>
				<span class="uppercase">{c().language}</span>
			</div>
			<div class={row}>
				<span class={rowLabel}>Foil</span>
				<span>{c().foil ? "Yes" : "No"}</span>
			</div>
			<div class={row}>
				<span class={rowLabel}>Owner</span>
				<span>{c().owner ?? "—"}</span>
			</div>
			<div class={row}>
				<span class={rowLabel}>Status</span>
				<StatusBadge card={c()} />
			</div>
			<Show when={c().notes}>
				<p class="border-t border-border pt-2 text-xs text-muted-foreground">
					{c().notes}
				</p>
			</Show>
		</div>
	);
}

/** Right-side drawer with the card's details (operator direction, replaces the popover). */
export function DetailDrawer(props: {
	card: CardLine;
	sets: Record<string, SetInfo>;
	onClose: () => void;
}) {
	return (
		<Dialog
			defaultOpen
			onOpenChange={(open) => {
				if (!open) props.onClose();
			}}
		>
			<Dialog.Portal>
				<Dialog.Overlay class="anim-fade fixed inset-0 z-40 bg-black/60" />
				<Dialog.Content class="anim-drawer-right fixed inset-y-0 right-0 z-50 flex w-80 max-w-[85vw] flex-col overflow-y-auto border-l border-border bg-popover p-4 text-popover-foreground focus-visible:outline-2 focus-visible:outline-offset-2">
					<div class="mb-2 flex items-center justify-between">
						<Dialog.Title class="text-sm font-bold tracking-tight">
							Card details
						</Dialog.Title>
						<Dialog.CloseButton
							aria-label="Close details"
							class="size-6 rounded-lg text-muted-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
						>
							<CloseX class="size-4" />
						</Dialog.CloseButton>
					</div>
					<DetailContent card={props.card} sets={props.sets} />
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog>
	);
}
