import { Checkbox } from "@kobalte/core/checkbox";
import { Popover } from "@kobalte/core/popover";
import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { COLOR_SECTIONS } from "../lib/cube";
import { cn } from "../lib/utils";
import type { CardLine, ColorCategory, Filters } from "../types";
import { Funnel } from "./Icons";

const controlClass = "size-4 rounded-lg bg-muted data-[checked]:bg-primary";
const labelClass = "text-sm";
const groupHeading =
	"mt-2 mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground first:mt-0";

function FilterCheckbox(props: {
	checked: boolean;
	onChange: (checked: boolean) => void;
	children: JSX.Element;
}) {
	return (
		<Checkbox
			checked={props.checked}
			onChange={props.onChange}
			class="flex items-center gap-2 rounded-lg py-0.5"
		>
			<Checkbox.Input />
			<Checkbox.Control class={controlClass}>
				<Checkbox.Indicator class="flex h-full w-full items-center justify-center">
					<span class="block size-2 rounded-full bg-primary" />
				</Checkbox.Indicator>
			</Checkbox.Control>
			<Checkbox.Label class={labelClass}>{props.children}</Checkbox.Label>
		</Checkbox>
	);
}

/** Toolbar filter popover (spec § Filters) — all controls AND together. */
export function FilterPopover(props: {
	allCards: CardLine[];
	filters: Filters;
	onChange: (filters: Filters) => void;
	triggerClass?: string;
}) {
	const [draft, setDraft] = createSignal(props.filters);
	const owners = () =>
		[...new Set(props.allCards.map((c) => c.owner ?? ""))]
			.filter(Boolean)
			.sort();
	const languages = () =>
		[...new Set(props.allCards.map((c) => c.language))].sort();
	const appliedCount = () => {
		const f = props.filters;
		return (
			f.colors.length +
			f.owners.length +
			(f.status !== "all" ? 1 : 0) +
			f.languages.length +
			(f.uncertainOnly ? 1 : 0)
		);
	};
	const draftActiveCount = () => {
		const f = draft();
		return (
			f.colors.length +
			f.owners.length +
			(f.status !== "all" ? 1 : 0) +
			f.languages.length +
			(f.uncertainOnly ? 1 : 0)
		);
	};
	const set = (patch: Partial<Filters>) => setDraft({ ...draft(), ...patch });

	return (
		<Popover
			gutter={8}
			onOpenChange={(open) => {
				if (open) setDraft(props.filters);
			}}
		>
			<Popover.Trigger
				class={cn(
					"flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-transparent bg-secondary px-3 text-sm text-foreground transition-opacity hover:opacity-90",
					props.triggerClass,
				)}
				aria-label="Filters"
			>
				<Funnel class="size-4" />
				Filters
				<Show when={appliedCount() > 0}>
					<span class="rounded-lg bg-primary px-1 text-xs font-medium text-primary-foreground">
						{appliedCount()}
					</span>
				</Show>
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Content class="anim-pop z-40 -mt-px w-64 max-h-[70vh] overflow-y-auto rounded-lg border border-border bg-popover p-3 text-popover-foreground">
					<div class="mb-2 flex items-center justify-between">
						<span class="font-bold tracking-tight">Filters</span>
						<Show when={draftActiveCount() > 0}>
							<button
								type="button"
								onClick={() =>
									set({
										colors: [],
										owners: [],
										status: "all",
										languages: [],
										uncertainOnly: false,
									})
								}
								class="rounded-lg px-1 text-xs text-muted-foreground transition-opacity hover:opacity-90"
							>
								Clear all
							</button>
						</Show>
					</div>

					<p class={groupHeading}>Color category</p>
					<div class="grid grid-cols-2 gap-x-2">
						<For each={COLOR_SECTIONS}>
							{(s) => (
								<FilterCheckbox
									checked={draft().colors.includes(s.key)}
									onChange={(v) =>
										set({
											colors: v
												? [...draft().colors, s.key as ColorCategory]
												: draft().colors.filter((c) => c !== s.key),
										})
									}
								>
									{s.label}
								</FilterCheckbox>
							)}
						</For>
					</div>

					<Show when={owners().length > 0}>
						<p class={groupHeading}>Owner</p>
						<div class="grid grid-cols-2 gap-x-2">
							<For each={owners()}>
								{(o) => (
									<FilterCheckbox
										checked={draft().owners.includes(o)}
										onChange={(v) =>
											set({
												owners: v
													? [...draft().owners, o]
													: draft().owners.filter((x) => x !== o),
											})
										}
									>
										{o}
									</FilterCheckbox>
								)}
							</For>
						</div>
					</Show>

					<p class={groupHeading}>Status</p>
					<div class="flex flex-col gap-0.5">
						<FilterCheckbox
							checked={draft().status === "proxy"}
							onChange={(v) =>
								set({
									status: v
										? "proxy"
										: draft().status === "proxy"
											? "all"
											: draft().status,
								})
							}
						>
							Proxy
						</FilterCheckbox>
						<FilterCheckbox
							checked={draft().status === "proxy-custom"}
							onChange={(v) =>
								set({
									status: v
										? "proxy-custom"
										: draft().status === "proxy-custom"
											? "all"
											: draft().status,
								})
							}
						>
							Proxy Custom
						</FilterCheckbox>
						<FilterCheckbox
							checked={draft().status === "authentic"}
							onChange={(v) =>
								set({
									status: v
										? "authentic"
										: draft().status === "authentic"
											? "all"
											: draft().status,
								})
							}
						>
							Authentic
						</FilterCheckbox>
					</div>

					<Show when={languages().length > 1}>
						<p class={groupHeading}>Language</p>
						<div class="grid grid-cols-2 gap-x-2">
							<For each={languages()}>
								{(l) => (
									<FilterCheckbox
										checked={draft().languages.includes(l)}
										onChange={(v) =>
											set({
												languages: v
													? [...draft().languages, l]
													: draft().languages.filter((x) => x !== l),
											})
										}
									>
										{l.toUpperCase()}
									</FilterCheckbox>
								)}
							</For>
						</div>
					</Show>

					<p class={groupHeading}>Identity</p>
					<FilterCheckbox
						checked={draft().uncertainOnly}
						onChange={(v) => set({ uncertainOnly: v })}
					>
						Uncertain only
					</FilterCheckbox>

					<div class="mt-3 border-t border-border pt-3">
						<Popover.CloseButton
							class="flex h-8 w-full cursor-pointer items-center justify-center rounded-lg bg-primary text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
							onClick={() => props.onChange(draft())}
						>
							Apply
						</Popover.CloseButton>
					</div>
				</Popover.Content>
			</Popover.Portal>
		</Popover>
	);
}
