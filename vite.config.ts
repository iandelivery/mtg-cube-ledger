/// <reference types="vitest/config" />

import { fileURLToPath } from "node:url";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

/**
 * Libraries still targeting Solid 1 — TanStack's solid adapters and
 * solid-loading-skeleton — import `solid-js`, `solid-js/store`, and
 * `solid-js/web` with names Solid 2 renamed or dropped. `@tanstack/solid-virtual`
 * is additionally replaced by a native Solid 2 binding over virtual-core.
 * Their imports are routed to the compat layer; app code keeps using
 * solid-js directly.
 */
const solidOneCompat = (): Plugin => ({
	name: "solid-one-compat",
	enforce: "pre",
	resolveId(source, importer) {
		if (source === "@tanstack/solid-virtual") {
			return fileURLToPath(
				new URL("./src/lib/tanstack-solid-virtual.ts", import.meta.url),
			);
		}
		const shimmed =
			importer?.includes("@tanstack") ||
			importer?.includes("solid-loading-skeleton");
		if (!shimmed) return null;
		if (source === "solid-js" || source === "solid-js/store") {
			return fileURLToPath(
				new URL("./src/lib/tanstack-solid-compat.ts", import.meta.url),
			);
		}
		if (source === "solid-js/web") {
			return fileURLToPath(
				new URL("./src/lib/solid-web-compat.ts", import.meta.url),
			);
		}
		return null;
	},
});

export default defineConfig({
	// GitHub Pages serves the site from a subfolder: the production site at
	// /mtg-cube-ledger/ and PR previews at /mtg-cube-ledger/pr-preview/pr-<n>/.
	// CI passes BASE_PATH; locally the app is served from the root.
	base: process.env.BASE_PATH ?? "/",
	plugins: [
		solidOneCompat(),
		solid({ start: true, diagnostics: true }),
		tailwindcss(),
	],
	server: {
		port: 3000,
	},
	build: {
		target: "esnext",
		assetsInlineLimit: 0,
	},
	test: {
		include: ["tests/**/*.test.?(c|m)[jt]s?(x)"],
	},
});
