import { type JSX, Show } from "@solidjs/web";

/**
 * Inline SVG icons — the GUI uses no emoji or unicode dingbats. All icons
 * inherit currentColor and size via the class prop.
 */
export function ChevronDown(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={props.class}
			aria-hidden="true"
		>
			<path d="M4 6l4 4 4-4" />
		</svg>
	);
}

export function SortCaret(props: {
	class?: string;
	descending: boolean;
}): JSX.Element {
	return (
		<svg
			viewBox="0 0 12 12"
			fill="currentColor"
			class={props.class}
			aria-hidden="true"
		>
			<Show when={props.descending} fallback={<path d="M6 2l4 5H2z" />}>
				<path d="M6 10L2 5h8z" />
			</Show>
		</svg>
	);
}

export function CloseX(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			class={props.class}
			aria-hidden="true"
		>
			<path d="M4 4l8 8M12 4l-8 8" />
		</svg>
	);
}

export function Sun(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			class={props.class}
			aria-hidden="true"
		>
			<circle cx="8" cy="8" r="3" />
			<path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6L13 13M13 3l-1.4 1.4M4.4 11.6L3 13" />
		</svg>
	);
}

export function Moon(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={props.class}
			aria-hidden="true"
		>
			<path d="M13.5 9.5A5.5 5.5 0 016.5 2.5a5.5 5.5 0 107 7z" />
		</svg>
	);
}

export function LayoutGrid(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={props.class}
			aria-hidden="true"
		>
			<rect x="2" y="2" width="5" height="5" rx="1" />
			<rect x="9" y="2" width="5" height="5" rx="1" />
			<rect x="2" y="9" width="5" height="5" rx="1" />
			<rect x="9" y="9" width="5" height="5" rx="1" />
		</svg>
	);
}

export function Folder(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={props.class}
			aria-hidden="true"
		>
			<path d="M1.5 4c0-.83.67-1.5 1.5-1.5h2.8l1.5 2H13c.83 0 1.5.67 1.5 1.5v6c0 .83-.67 1.5-1.5 1.5H3c-.83 0-1.5-.67-1.5-1.5V4z" />
		</svg>
	);
}

export function ArrowUpDown(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={props.class}
			aria-hidden="true"
		>
			<path d="M8 2.5v11" />
			<path d="M5 5.5l3-3 3 3" />
			<path d="M5 10.5l3 3 3-3" />
		</svg>
	);
}

export function ArrowUpWideNarrow(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={props.class}
			aria-hidden="true"
		>
			<path d="M2 4.5h6" />
			<path d="M2 8h4" />
			<path d="M2 11.5h2" />
			<path d="M13 13V3" />
			<path d="M10.5 5.5L13 3l2.5 2.5" />
		</svg>
	);
}

export function ArrowDownWideNarrow(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={props.class}
			aria-hidden="true"
		>
			<path d="M2 4.5h6" />
			<path d="M2 8h4" />
			<path d="M2 11.5h2" />
			<path d="M13 3v10" />
			<path d="M10.5 10.5L13 13l2.5-2.5" />
		</svg>
	);
}

export function Inbox(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={props.class}
			aria-hidden="true"
		>
			<path d="M2.5 9.5V12c0 .83.67 1.5 1.5 1.5h8c.83 0 1.5-.67 1.5-1.5V9.5" />
			<path d="M2.5 9.5h2.8l1.2 1.8h3l1.2-1.8h2.8" />
			<path d="M2.5 9.5L4.2 3.6A1.5 1.5 0 0 1 5.65 2.5h4.7a1.5 1.5 0 0 1 1.45 1.1l1.7 5.9" />
		</svg>
	);
}

export function Funnel(props: { class?: string }): JSX.Element {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			class={props.class}
			aria-hidden="true"
		>
			<path d="M2.5 2.5h11l-4 4.6V12l-3 1.5V7.1l-4-4.6z" />
		</svg>
	);
}
