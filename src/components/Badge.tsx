import { Badge as KBadge } from "@kobalte/core/badge";
import { Show } from "solid-js";
import { cn } from "../lib/utils";
import type { CardLine } from "../types";

const chip =
	"inline-flex items-center rounded-lg px-1 py-px text-[0.625rem] leading-tight font-medium";

/**
 * Per-card badges, exactly the settled set: PROXY/AUTHENTIC (styled by
 * proxy_style), owner, language when ≠ en, "?" when uncertain. Nothing more
 * (spec § Grid — compare Moxfield's tag chips/avatars, a recorded divergence).
 * Built on the Kobalte Badge primitive.
 */
export function StatusBadge(props: { card: CardLine }) {
	return (
		<Show
			when={props.card.status === "proxy"}
			fallback={
				<KBadge
					as="span"
					class={cn(
						chip,
						"border border-border bg-background text-muted-foreground",
					)}
				>
					AUTHENTIC
				</KBadge>
			}
		>
			<KBadge
				as="span"
				class={cn(
					chip,
					props.card.proxy_style === "custom"
						? "bg-primary text-primary-foreground"
						: "border border-primary bg-background text-primary",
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
			<KBadge as="span" class={cn(chip, "bg-background text-muted-foreground")}>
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
			class={cn(chip, "bg-primary text-primary-foreground")}
			title="uncertain — identity unverified"
		>
			?
		</KBadge>
	);
}
