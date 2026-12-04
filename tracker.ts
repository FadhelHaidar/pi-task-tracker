/**
 * Task-list model and progress widget.
 *
 * Ported from pi-plannotator-compact (`apps/pi-extension/progress-widget.ts` and
 * the display helpers in `config.ts`), with the plan-mode plumbing removed: the
 * list now comes from the `tasks` tool instead of an approved plan file.
 */
import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";

/** One tracked task. `step` is 1-based and matches `[DONE:n]` markers. */
export interface TaskItem {
	step: number;
	text: string;
	completed: boolean;
}

/** Widget layouts. `off` hides the widget entirely (footer count stays). */
export type WidgetMode = "compact" | "full";
export type TrackerMode = WidgetMode | "off";

/** Compact mode shows this many pending rows before folding into a count row. */
export const COMPACT_PENDING_ROWS = 3;

/** Mode order for the /task-tracker cycle and the Alt+O shortcut. */
export const TRACKER_MODE_ORDER: ReadonlyArray<TrackerMode> = ["off", "compact", "full"];

/** A single task as accepted by the `tasks` tool. */
export interface TaskInput {
	text: string;
	done?: boolean;
}

/**
 * Build the tracked list from a tool call: the call is authoritative, so the
 * previous list is dropped and steps are renumbered from 1.
 */
export function normalizeTasks(tasks: ReadonlyArray<TaskInput>): TaskItem[] {
	return tasks.map((task, index) => ({
		step: index + 1,
		text: task.text.trim(),
		completed: task.done === true,
	}));
}

/** Remove only the item's own redundant ordinal, without changing stored text. */
export function taskDisplayText(task: { step: number; text: string }): string {
	const prefix = `${task.step}.`;
	return task.text.startsWith(prefix) && /^\s/.test(task.text.slice(prefix.length))
		? task.text.slice(prefix.length).trimStart()
		: task.text;
}

export function formatTaskCounts(items: ReadonlyArray<TaskItem>): {
	completedCount: number;
	totalCount: number;
	remainingCount: number;
} {
	const totalCount = items.length;
	const completedCount = items.filter((item) => item.completed).length;
	return { completedCount, totalCount, remainingCount: totalCount - completedCount };
}

/** Remaining work as prompt-ready `- [ ] n. text` lines ("" when all done). */
export function formatRemainingTasks(items: ReadonlyArray<TaskItem>): string {
	return items
		.filter((item) => !item.completed)
		.map((item) => `- [ ] ${item.step}. ${taskDisplayText(item)}`)
		.join("\n");
}

/** Step numbers reported this turn via `[DONE:n]` markers. */
export function extractDoneSteps(message: string): number[] {
	const steps: number[] = [];
	for (const match of message.matchAll(/\[DONE:(\d+)\]/gi)) {
		const step = Number(match[1]);
		if (Number.isFinite(step)) steps.push(step);
	}
	return steps;
}

/**
 * Tick every step named by a `[DONE:n]` marker. Returns true when at least one
 * task changed, so callers only redraw and persist on real progress.
 */
export function markCompletedSteps(message: string, items: TaskItem[]): boolean {
	let changed = false;
	for (const step of extractDoneSteps(message)) {
		const item = items.find((candidate) => candidate.step === step);
		if (item && !item.completed) {
			item.completed = true;
			changed = true;
		}
	}
	return changed;
}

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
