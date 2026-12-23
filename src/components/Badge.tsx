import { Badge as KBadge } from "@kobalte/core/badge";
import { Show } from "solid-js";
import { cn } from "../lib/utils";
import type { CardLine } from "../types";

const chip =
	"inline-flex items-center gap-0.5 rounded-md border border-border px-1.5 py-0.5 text-[0.6875rem] leading-none font-medium";

/**
 * Per-card badges, exactly the settled set: PROXY/AUTHENTIC (styled by
 * proxy_style), owner, language when ≠ en, "?" when uncertain. Nothing more
 * (spec § Grid — compare Moxfield's tag chips/avatars, a recorded divergence).
 * Built on the Kobalte Badge primitive. Proxy and proxy-custom share one
 * filled look; the owner chip uses the neutral secondary fill so cards'
 * provenance reads apart from their status at a glance.
 */
export function StatusBadge(props: { card: CardLine }) {
	return (
		<Show
			when={props.card.status === "proxy"}
			fallback={
				<KBadge
					as="span"
					class={cn(chip, "bg-background text-muted-foreground")}
				>
					AUTHENTIC
				</KBadge>
			}
		>
			<KBadge
				as="span"
				class={cn(
					chip,
					"border-transparent bg-primary text-primary-foreground",
				)}
			>
				PROXY{props.card.proxy_style === "custom" ? " · CUSTOM" : ""}
			</KBadge>
		</Show>
	);
}

export function OwnerBadge(props: { card: CardLine }) {
	return (
		<Show when={props.card.owner}>
			<KBadge
				as="span"
				class={cn(chip, "border-transparent bg-secondary text-foreground")}
			>
				{props.card.owner}
			</KBadge>
		</Show>
	);
}

export function LanguageBadge(props: { card: CardLine }) {
	return (
		<Show when={props.card.language !== "en"}>
			<KBadge as="span" class={cn(chip, "bg-background text-muted-foreground")}>
				{props.card.language.toUpperCase()}
			</KBadge>
		</Show>
	);
}

export function UncertainBadge() {
	return (
		<KBadge
			as="span"
			class={cn(chip, "border-transparent bg-primary text-primary-foreground")}
			title="uncertain — identity unverified"
		>
			?
		</KBadge>
	);
}
