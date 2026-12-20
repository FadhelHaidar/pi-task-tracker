/**
 * Progress widget rendering for TUI and RPC front ends.
 *
 * Ported from pi-plannotator-compact (`apps/pi-extension/progress-widget.ts`).
 */
import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";
import type { WidgetMode } from "./config.ts";
import { formatTaskCounts, taskDisplayText, type TaskItem } from "./tasks.ts";

/** Compact mode shows this many pending rows before folding into a count row. */
export const COMPACT_PENDING_ROWS = 3;

/** Widget rendering without a theme, for RPC front ends that take plain lines. */
export const PLAIN_THEME = { fg: (_color: string, text: string) => text };

/**
 * Presentation only: never shorten or mutate the task list.
 *
 * `compact` shows the count plus up to three pending steps and a hidden-step
 * count; `full` shows every step in order with completed rows checked.
 */
export function renderProgressLines(
	items: ReadonlyArray<TaskItem>,
	theme: Pick<Theme, "fg">,
	mode: WidgetMode = "compact",
): string[] {
	if (items.length === 0) return [];
	const { completedCount, totalCount } = formatTaskCounts(items);
	const lines = [theme.fg("accent", `Plan: ${completedCount}/${totalCount} complete`)];

	if (mode === "full") {
		for (const item of items) {
			if (item.completed) {
				lines.push(
					theme.fg("success", "☑ ") +
						theme.fg("muted", `${item.step}. ${taskDisplayText(item)}`.replace(/[\r\n\t]+/g, " ")),
				);
			} else {
				lines.push(theme.fg("muted", "☐ ") + `${item.step}. ${taskDisplayText(item)}`.replace(/[\r\n\t]+/g, " "));
			}
		}
	} else {
		const pending = items.filter((item) => !item.completed);
		for (const item of pending.slice(0, COMPACT_PENDING_ROWS)) {
			lines.push(theme.fg("muted", `☐ ${item.step}. `) + taskDisplayText(item).replace(/[\r\n\t]+/g, " "));
		}
		if (pending.length > COMPACT_PENDING_ROWS) {
			lines.push(theme.fg("muted", `… ${pending.length - COMPACT_PENDING_ROWS} more pending`));
		}
	}
	return lines;
}

/** TUI widget: snapshot the list so a redraw never reads half-updated state. */
export function createProgressWidget(
	items: ReadonlyArray<TaskItem>,
	theme: Pick<Theme, "fg">,
	mode: WidgetMode = "compact",
) {
	const snapshot = items.map((item) => ({ ...item }));
	const render = (width: number): string[] => {
		if (width <= 0) return [];
		// truncateToWidth appends reset escapes around the ellipsis; account for
		// them so every rendered row truly fits the supplied widget width.
		return renderProgressLines(snapshot, theme, mode).map((line) => {
			const rendered = truncateToWidth(line, width);
			const visible = rendered.replace(/\x1b\[[0-9;]*m/g, "");
			return visible.length <= width ? rendered : visible;
		});
	};
	return {
		invalidate() {}, // No cached theme strings or width-dependent layout.
		render,
	};
}
