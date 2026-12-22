import { Checkbox } from "@kobalte/core/checkbox";
import { Popover } from "@kobalte/core/popover";
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { COLOR_SECTIONS } from "../lib/cube";
import { cn } from "../lib/utils";
import type { CardLine, ColorCategory, Filters } from "../types";

const controlClass =
	"size-4 rounded-lg border border-input bg-background data-[checked]:border-primary data-[checked]:bg-primary";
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
			class="flex items-center gap-2 rounded-lg py-0.5 focus-within:outline-2 focus-within:outline-offset-2"
		>
			<Checkbox.Input />
			<Checkbox.Control class={controlClass}>
				<Checkbox.Indicator>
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
	const owners = () =>
		[...new Set(props.allCards.map((c) => c.owner ?? ""))]
			.filter(Boolean)
			.sort();
	const languages = () =>
		[...new Set(props.allCards.map((c) => c.language))].sort();
	const activeCount = () => {
		const f = props.filters;
		return (
			f.colors.length +
			f.owners.length +
			(f.status !== "all" ? 1 : 0) +
			(f.proxyStyle !== "all" ? 1 : 0) +
			f.languages.length +
			(f.uncertainOnly ? 1 : 0)
		);
	};
	const set = (patch: Partial<Filters>) =>
		props.onChange({ ...props.filters, ...patch });

	return (
		<Popover gutter={8}>
			<Popover.Trigger
				class={cn(
					"flex h-8 items-center gap-1 rounded-lg border border-border bg-secondary px-3 text-sm text-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 data-[expanded]:bg-accent",
					props.triggerClass,
				)}
				aria-label="Filters"
			>
				Filters
				<Show when={activeCount() > 0}>
					<span class="rounded-lg bg-primary px-1 text-xs font-medium text-primary-foreground">
						{activeCount()}
					</span>
				</Show>
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Content class="anim-pop z-40 w-64 max-h-[70vh] overflow-y-auto rounded-lg border border-border bg-popover p-3 text-popover-foreground focus-visible:outline-2 focus-visible:outline-offset-2">
					<div class="mb-2 flex items-center justify-between">
						<span class="font-bold tracking-tight">Filters</span>
						<Show when={activeCount() > 0}>
							<button
								type="button"
								onClick={() =>
									set({
										colors: [],
										owners: [],
										status: "all",
										proxyStyle: "all",
										languages: [],
										uncertainOnly: false,
									})
								}
								class="rounded-lg px-1 text-xs text-muted-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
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
									checked={props.filters.colors.includes(s.key)}
									onChange={(v) =>
										set({
											colors: v
												? [...props.filters.colors, s.key as ColorCategory]
												: props.filters.colors.filter((c) => c !== s.key),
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
										checked={props.filters.owners.includes(o)}
										onChange={(v) =>
											set({
												owners: v
													? [...props.filters.owners, o]
													: props.filters.owners.filter((x) => x !== o),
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
							checked={props.filters.status === "proxy"}
							onChange={(v) =>
								set({
									status: v
										? "proxy"
										: props.filters.status === "proxy"
											? "all"
											: props.filters.status,
								})
							}
						>
							Proxy
						</FilterCheckbox>
						<FilterCheckbox
							checked={props.filters.status === "authentic"}
							onChange={(v) =>
								set({
									status: v
										? "authentic"
										: props.filters.status === "authentic"
											? "all"
											: props.filters.status,
								})
							}
						>
							Authentic
						</FilterCheckbox>
						<Show when={props.filters.status === "proxy"}>
							<div class="ml-6 flex gap-3">
								<FilterCheckbox
									checked={props.filters.proxyStyle === "faithful"}
									onChange={(v) =>
										set({
											proxyStyle: v
												? "faithful"
												: props.filters.proxyStyle === "faithful"
													? "all"
													: props.filters.proxyStyle,
										})
									}
								>
									Faithful
								</FilterCheckbox>
								<FilterCheckbox
									checked={props.filters.proxyStyle === "custom"}
									onChange={(v) =>
										set({
											proxyStyle: v
												? "custom"
												: props.filters.proxyStyle === "custom"
													? "all"
													: props.filters.proxyStyle,
										})
									}
								>
									Custom
								</FilterCheckbox>
							</div>
						</Show>
					</div>

					<Show when={languages().length > 1}>
						<p class={groupHeading}>Language</p>
						<div class="grid grid-cols-2 gap-x-2">
							<For each={languages()}>
								{(l) => (
									<FilterCheckbox
										checked={props.filters.languages.includes(l)}
										onChange={(v) =>
											set({
												languages: v
													? [...props.filters.languages, l]
													: props.filters.languages.filter((x) => x !== l),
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
						checked={props.filters.uncertainOnly}
						onChange={(v) => set({ uncertainOnly: v })}
					>
						Uncertain only
					</FilterCheckbox>
				</Popover.Content>
			</Popover.Portal>
		</Popover>
	);
}
