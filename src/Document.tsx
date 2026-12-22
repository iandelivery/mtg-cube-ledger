import { HydrationScript } from "@solidjs/web";
import type { ParentProps } from "solid-js";
import meta from "./data/meta.json";

// The document shell (the index.html replacement), picked up by the
// src/Document.* convention; it must render the full <html> and ships no
// client JS beyond the inline theme probe. The theme script runs before paint
// so there is no flash: stored preference wins, else the system's.
const themeProbe = `try{var t=localStorage.getItem('theme');if(t==='light'||(t===null&&window.matchMedia('(prefers-color-scheme: light)').matches)){document.documentElement.dataset.theme='light';}}catch(e){}`;

export default function Document(props: ParentProps) {
	return (
		<html lang="en">
			<head>
				<meta charset="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<link rel="icon" href={`${import.meta.env.BASE_URL}favicon.ico`} />
				<title>{meta.title}</title>
				<script innerHTML={themeProbe} />
				<HydrationScript />
			</head>
			<body>{props.children}</body>
		</html>
	);
}
