import { Dialog } from "@kobalte/core/dialog";
import { For, Show } from "solid-js";
import type { CardLine } from "../types";
import { CloseX } from "./Icons";

/**
 * The incoming queue in a left-side drawer (operator direction, replaces the
 * top strip): one compact line per pending card — name · owner · uncertain
 * marker — count in the header.
 */
export function IncomingDrawer(props: {
	cards: CardLine[];
	open: boolean;
	onClose: () => void;
}) {
	return (
		<Show when={props.open}>
			<Dialog
				defaultOpen
				onOpenChange={(open) => {
					if (!open) props.onClose();
				}}
			>
				<Dialog.Portal>
					<Dialog.Overlay class="anim-fade fixed inset-0 z-40 bg-black/60" />
					<Dialog.Content
						aria-label="Incoming cards"
						class="anim-drawer-left fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-border bg-popover p-4 text-popover-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
					>
						<div class="mb-2 flex items-center justify-between">
							<Dialog.Title class="text-sm font-bold tracking-tight">
								Incoming{" "}
								<span class="font-normal text-muted-foreground">
									· {props.cards.length}
								</span>
							</Dialog.Title>
							<Dialog.CloseButton
								aria-label="Close incoming"
								class="size-6 rounded-lg text-muted-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
							>
								<CloseX class="size-4" />
							</Dialog.CloseButton>
						</div>
						<ul class="flex flex-col gap-1">
							<For each={props.cards}>
								{(c) => (
									<li class="flex items-baseline gap-2 text-sm">
										<span class="min-w-0 flex-1 font-medium">{c.name}</span>
										<span class="shrink-0 text-muted-foreground">
											{c.owner ?? ""}
										</span>
										<Show when={c.uncertain}>
											<span
												class="shrink-0 rounded-lg bg-primary px-1 text-xs font-medium text-primary-foreground"
												title="uncertain — identity unverified"
											>
												?
											</span>
										</Show>
									</li>
								)}
							</For>
						</ul>
					</Dialog.Content>
				</Dialog.Portal>
			</Dialog>
		</Show>
	);
}
