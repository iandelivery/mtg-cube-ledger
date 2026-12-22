import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";
import { Moon, Sun } from "./Icons";

const STORAGE_KEY = "theme";

const initialLight = () =>
	typeof document !== "undefined" &&
	document.documentElement.dataset.theme === "light";

/**
 * Light/dark toggle as a single icon button, matching the other toolbar
 * controls' height. Initial theme is applied by the inline head script in
 * Document.tsx (no FOUC); this toggles the attribute and persists it. The
 * icon shows the theme the click switches to (sun on dark, moon on light).
 */
export function ThemeToggle(): JSX.Element {
	const [light, setLight] = createSignal(initialLight());
	const apply = () => {
		const next = !light();
		setLight(next);
		if (next) document.documentElement.dataset.theme = "light";
		else delete document.documentElement.dataset.theme;
		try {
			localStorage.setItem(STORAGE_KEY, next ? "light" : "dark");
		} catch {
			// storage unavailable (private mode) — theme still applies for the session
		}
	};
	return (
		<button
			type="button"
			onClick={apply}
			aria-label={light() ? "Switch to dark theme" : "Switch to light theme"}
			class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
		>
			<Show when={light()} fallback={<Sun class="size-4" />}>
				<Moon class="size-4" />
			</Show>
		</button>
	);
}
