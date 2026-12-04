/**
 * Pi Task Track — the execution tracker from pi-plannotator-compact, standalone.
 *
 * Plan mode, browser review, annotations and the todo-file mirror are gone; what
 * remains is the tracker: a task list the agent maintains with the `tasks` tool,
 * a compact/full progress widget above the editor, a footer count, `[DONE:n]`
 * progress markers, and the off/compact/full mode switch (Alt+O).
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Key } from "@earendil-works/pi-tui";
import { type Static, Type } from "typebox";
import { loadTrackerConfig, saveTrackerConfig } from "./config.ts";
import {
	createProgressWidget,
	formatRemainingTasks,
	formatTaskCounts,
	markCompletedSteps,
	normalizeTasks,
	renderProgressLines,
	taskDisplayText,
	TRACKER_MODE_ORDER,
	type TaskItem,
	type TrackerMode,
} from "./tracker.ts";

const WIDGET_KEY = "pi-task-track";
const STATUS_KEY = "pi-task-track";
const STATE_ENTRY = "pi-task-track";
const TOOL_NAME = "tasks";
const MAX_TASKS = 50;

/** Widget rendering without a theme, for RPC front ends that take plain lines. */
const PLAIN_THEME = { fg: (_color: string, text: string) => text };

const TaskSchema = Type.Object({
	text: Type.String({
		description: "One-line task, imperative, without its own step number",
		minLength: 1,
		maxLength: 200,
	}),
	done: Type.Optional(
		Type.Boolean({
			description: "True only when this task is finished and verified",
		}),
	),
});

const TasksParamsSchema = Type.Object({
	tasks: Type.Array(TaskSchema, {
		description:
			"Complete authoritative task list in plan order; include every task to keep, omit a task to remove it, and pass an empty list to clear the tracker",
		maxItems: MAX_TASKS,
	}),
});

type TasksParams = Static<typeof TasksParamsSchema>;

function getAssistantMessageText(message: unknown): string | null {
	if (typeof message !== "object" || message === null) return null;
	const { role, content } = message as { role?: unknown; content?: unknown };
	if (role !== "assistant" || !Array.isArray(content)) return null;
	const text = content
		.filter((block): block is { type: "text"; text: string } => {
			const candidate = block as { type?: unknown; text?: unknown };
			return candidate.type === "text" && typeof candidate.text === "string";
		})
		.map((block) => block.text)
		.join("\n");
	return text.trim() ? text : null;
}

/** Persisted state is untrusted input: rebuild the list from known fields only. */
function sanitizeTasks(value: unknown): TaskItem[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((raw, index) => {
		if (typeof raw !== "object" || raw === null) return [];
		const text = (raw as { text?: unknown }).text;
		if (typeof text !== "string" || !text.trim()) return [];
		return [{ step: index + 1, text: text.trim(), completed: (raw as { completed?: unknown }).completed === true }];
	});
}

function formatTaskChange(items: ReadonlyArray<TaskItem>): string {
	if (items.length === 0) return "Task list cleared.";
	const { completedCount, totalCount } = formatTaskCounts(items);
	const header =
		completedCount === totalCount
			? `Plan: ${completedCount}/${totalCount} complete — all steps done.`
			: `Plan: ${completedCount}/${totalCount} complete`;
	const remaining = formatRemainingTasks(items);
	if (remaining) return `${header}\n${remaining}`;
	// Keep the result shape stable when nothing remains: echo the finished steps
	// instead of collapsing to a bare header the model cannot reconcile.
	const finished = items.map((item) => `- [x] ${item.step}. ${taskDisplayText(item)}`).join("\n");
	return `${header}\n${finished}`;
}

export default function taskTrackExtension(pi: ExtensionAPI): void {
	let tasks: TaskItem[] = [];
	let mode: TrackerMode = loadTrackerConfig().widgetMode;
	/** Last live UI context: shutdown has no context, but the widget still needs clearing. */
	let uiContext: ExtensionContext | undefined;

	function persistState(): void {
		pi.appendEntry(STATE_ENTRY, { tasks });
	}

	function readPersistedTasks(ctx: ExtensionContext): TaskItem[] {
		const entries = ctx.sessionManager.getBranch() as ReadonlyArray<{
			type?: string;
			customType?: string;
			data?: unknown;
		}>;
		for (let i = entries.length - 1; i >= 0; i--) {
			const entry = entries[i];
			if (entry?.type !== "custom" || entry.customType !== STATE_ENTRY) continue;
			return sanitizeTasks((entry.data as { tasks?: unknown } | undefined)?.tasks);
		}
		return [];
	}

	/** Footer count: visible in every mode, including "off" (as in Plannotator). */
	function updateStatus(ctx: ExtensionContext): void {
		if (!ctx.hasUI) return;
		if (tasks.length === 0) {
			ctx.ui.setStatus(STATUS_KEY, undefined);
			return;
		}
		const { completedCount, totalCount } = formatTaskCounts(tasks);
		ctx.ui.setStatus(STATUS_KEY, ctx.ui.theme.fg("accent", `📋 ${completedCount}/${totalCount}`));
	}

	function updateWidget(ctx: ExtensionContext): void {
		if (!ctx.hasUI) return;
		if (mode === "off" || tasks.length === 0) {
			ctx.ui.setWidget(WIDGET_KEY, undefined);
			return;
		}
		if (ctx.mode === "rpc") {
			ctx.ui.setWidget(WIDGET_KEY, renderProgressLines(tasks, PLAIN_THEME, mode));
			return;
		}
		const widgetMode = mode;
		ctx.ui.setWidget(WIDGET_KEY, (_tui, theme) => createProgressWidget(tasks, theme, widgetMode));
	}

	function refresh(ctx: ExtensionContext): void {
		uiContext = ctx;
		updateStatus(ctx);
		updateWidget(ctx);
	}

	function restore(ctx: ExtensionContext): void {
		tasks = readPersistedTasks(ctx);
		mode = loadTrackerConfig().widgetMode;
		refresh(ctx);
	}

	function setMode(next: TrackerMode, ctx: ExtensionContext): void {
		mode = next;
		updateWidget(ctx);
		const saved = saveTrackerConfig({ widgetMode: next });
		const suffix = next === "off" ? " (footer count unchanged)" : "";
		ctx.ui.notify(
			saved
				? `Task tracker: ${next}${suffix}.`
				: `Task tracker: ${next} for this session only; preference could not be saved.`,
			saved ? "info" : "warning",
		);
	}

	function cycleMode(ctx: ExtensionContext): void {
		const next = TRACKER_MODE_ORDER[(TRACKER_MODE_ORDER.indexOf(mode) + 1) % TRACKER_MODE_ORDER.length]!;
		setMode(next, ctx);
	}

	pi.registerTool({
		name: TOOL_NAME,
		label: "Tasks",
		description: `Maintain the tracked task list with one atomic call. Every call replaces the list: include every task to keep, in plan order, and omit a task to remove it. Steps are numbered from 1 in that order. Pass an empty list to clear the tracker. Up to ${MAX_TASKS} tasks.`,
		promptSnippet: "Maintain the tracked task list with one atomic call",
		promptGuidelines: [
			"When a task needs a plan of 3+ steps, define it yourself and call tasks before beginning implementation or other substantive work.",
			"Each tasks call replaces the list: include every task to keep, in plan order; omitted tasks are deleted.",
			"Set done: true only after the task is implemented and verified; never mark work done to tidy the list.",
			"You may tick finished steps in a later reply with [DONE:n] markers (step numbers from the tracker) instead of resending the whole list.",
			"Leave a finished list in place: do not clear it just because every step is done.",
			"Clear the list only when the conversation moves to an unrelated topic, a new plan replaces it, or the user asks.",
		],
		parameters: TasksParamsSchema,
		executionMode: "sequential",

		async execute(_toolCallId, params: TasksParams, signal, _onUpdate, ctx) {
			if (signal?.aborted) {
				throw signal.reason instanceof Error ? signal.reason : new Error("Task update cancelled");
			}
			tasks = normalizeTasks(params.tasks);
			refresh(ctx);
			persistState();
			return {
				content: [{ type: "text" as const, text: formatTaskChange(tasks) }],
				details: { tasks },
			};
		},
	});

	pi.registerCommand("task-tracker", {
		description: "Task tracker mode: off, compact (default), full, toggle, or status",
		handler: async (args, ctx) => {
			const action = args.trim() || "toggle";
			if (action === "status") {
				ctx.ui.notify(`Task tracker: ${mode}${tasks.length ? ` (${formatTaskCounts(tasks).completedCount}/${tasks.length} complete)` : " (no tasks)"}.`);
				return;
			}
			if (action === "toggle") {
				cycleMode(ctx);
				return;
			}
			if (action === "on") {
				setMode("compact", ctx);
				return;
			}
			if (action === "off" || action === "compact" || action === "full") {
				setMode(action, ctx);
				return;
			}
			ctx.ui.notify("Usage: /task-tracker [off|compact|full|toggle|status]", "warning");
		},
	});

	pi.registerShortcut(Key.alt("o"), {
		description: "Cycle task tracker: off → compact → full → off",
		handler: async (ctx) => cycleMode(ctx),
	});

	// Cheap per-turn progress: [DONE:n] ticks a step without a full tool call.
	pi.on("turn_end", async (event, ctx) => {
		if (tasks.length === 0) return;
		const text = getAssistantMessageText(event.message);
		if (!text) return;
		if (!markCompletedSteps(text, tasks)) return;
		refresh(ctx);
		persistState();
	});

	pi.on("session_start", async (_event, ctx) => restore(ctx));
	pi.on("session_tree", async (_event, ctx) => restore(ctx));
	pi.on("session_shutdown", async () => {
		// Pi tears the UI down with the session; clearing by key stops a stale
		// tracker from surviving a /reload into a session with no tasks.
		try {
			uiContext?.ui.setWidget(WIDGET_KEY, undefined);
		} catch {
			// The context is already invalid on some teardown paths.
		}
		uiContext = undefined;
	});
}
