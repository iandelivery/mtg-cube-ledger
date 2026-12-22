import { Switch } from "@kobalte/core/switch";
import { createSignal, Show } from "solid-js";
import { Moon, Sun } from "./Icons";

const STORAGE_KEY = "theme";

const initialLight = () =>
	typeof document !== "undefined" &&
	document.documentElement.dataset.theme === "light";

/**
 * Light/dark switch on the Kobalte Switch primitive. Initial theme is applied
 * by the inline head script in Document.tsx (no FOUC); this toggles the
 * attribute and persists it.
 */
export function ThemeToggle() {
	const [light, setLight] = createSignal(initialLight());
	const apply = (v: boolean) => {
		setLight(v);
		if (v) document.documentElement.dataset.theme = "light";
		else delete document.documentElement.dataset.theme;
		try {
			localStorage.setItem(STORAGE_KEY, v ? "light" : "dark");
		} catch {
			// storage unavailable (private mode) — theme still applies for the session
		}
	};
	return (
		<Switch
			checked={light()}
			onChange={apply}
			aria-label={light() ? "Switch to dark theme" : "Switch to light theme"}
			class="flex cursor-pointer items-center gap-1.5 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
		>
			<Switch.Input />
			<Switch.Control class="h-5 w-9 rounded-full border border-border bg-secondary p-0.5 transition-colors data-[checked]:bg-primary">
				<Switch.Thumb class="size-4 rounded-full bg-background transition-transform data-[checked]:translate-x-4" />
			</Switch.Control>
			<Show when={light()} fallback={<Moon class="size-4 text-foreground" />}>
				<Sun class="size-4 text-foreground" />
			</Show>
		</Switch>
	);
}
