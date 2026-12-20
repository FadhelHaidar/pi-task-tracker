/**
 * Task-list domain model, normalization, sanitization, formatting, and
 * `[DONE:n]` progress-marker handling. Pure TypeScript with no Pi or TUI deps.
 */

/** One tracked task. `step` is 1-based and matches `[DONE:n]` markers. */
export interface TaskItem {
	step: number;
	text: string;
	completed: boolean;
}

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

/** Persisted state is untrusted input: rebuild the list from known fields only. */
export function sanitizeTasks(value: unknown): TaskItem[] {
	if (!Array.isArray(value)) return [];
	return normalizeTasks(
		value.flatMap((raw) => {
			if (typeof raw !== "object" || raw === null) return [];
			const text = (raw as { text?: unknown }).text;
			if (typeof text !== "string" || !text.trim()) return [];
			return [{ text, done: (raw as { completed?: unknown }).completed === true }];
		}),
	);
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
