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
