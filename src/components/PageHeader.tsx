import type { JSX } from "@solidjs/web";
import meta from "../data/meta.json";

/** The page title plus total count, shared by the grid scroller and the datagrid. */
export function PageHeader(props: { count: number }): JSX.Element {
	return (
		<div class="mb-4 flex items-baseline gap-2">
			<h1 class="text-4xl font-bold tracking-tight">{meta.title}</h1>
			<span class="text-sm font-normal text-muted-foreground">
				{props.count} {props.count === 1 ? "card" : "cards"}
			</span>
		</div>
	);
}
