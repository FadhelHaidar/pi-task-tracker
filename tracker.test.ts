import { describe, expect, test } from "bun:test";
import {
	COMPACT_PENDING_ROWS,
	createProgressWidget,
	extractDoneSteps,
	formatRemainingTasks,
	formatTaskCounts,
	markCompletedSteps,
	normalizeTasks,
	renderProgressLines,
	taskDisplayText,
	type TaskItem,
} from "./tracker.ts";

/** Uncolored theme stub: assertions read the plain text. */
const plainTheme = { fg: (_color: string, text: string) => text };

function tasks(...spec: Array<[string, boolean?]>): TaskItem[] {
	return normalizeTasks(spec.map(([text, done]) => ({ text, done })));
}

function stripAnsi(line: string): string {
	return line.replace(/\x1b\[[0-9;]*m/g, "");
}

describe("normalizeTasks", () => {
	test("numbers steps from 1, trims text, maps done to completed", () => {
		expect(normalizeTasks([{ text: "  first  " }, { text: "second", done: true }])).toEqual([
			{ step: 1, text: "first", completed: false },
			{ step: 2, text: "second", completed: true },
		]);
	});

	test("treats a non-true done as pending", () => {
		expect(normalizeTasks([{ text: "x", done: false }])[0]?.completed).toBe(false);
	});

	test("empty list stays empty", () => {
		expect(normalizeTasks([])).toEqual([]);
	});
});

describe("taskDisplayText", () => {
	test("strips only the task's own ordinal", () => {
		expect(taskDisplayText({ step: 2, text: "2. write tests" })).toBe("write tests");
	});

	test("keeps a leading number that is not its own ordinal", () => {
		expect(taskDisplayText({ step: 2, text: "3 retries" })).toBe("3 retries");
		expect(taskDisplayText({ step: 2, text: "2.5x faster" })).toBe("2.5x faster");
	});
});

describe("formatTaskCounts / formatRemainingTasks", () => {
	test("counts completed and remaining", () => {
		expect(formatTaskCounts(tasks(["a", true], ["b"], ["c"]))).toEqual({
			completedCount: 1,
			totalCount: 3,
			remainingCount: 2,
		});
	});

	test("lists pending tasks only, as prompt-ready checkboxes", () => {
		expect(formatRemainingTasks(tasks(["done", true], ["todo"]))).toBe("- [ ] 2. todo");
	});

	test("all done yields no remaining block", () => {
		expect(formatRemainingTasks(tasks(["done", true]))).toBe("");
	});
});

describe("[DONE:n] markers", () => {
	test("extracts step numbers case-insensitively and ignores junk", () => {
		expect(extractDoneSteps("ok [DONE:1] and [done:3] but [DONE:x] [DONE:]")).toEqual([1, 3]);
	});

	test("ticks matching steps and reports a change", () => {
		const items = tasks(["a"], ["b"], ["c"]);
		expect(markCompletedSteps("finished [DONE:2]", items)).toBe(true);
		expect(items.map((item) => item.completed)).toEqual([false, true, false]);
	});

	test("no change for unknown, missing, or already-completed steps", () => {
		const items = tasks(["a", true]);
		expect(markCompletedSteps("[DONE:9]", items)).toBe(false);
		expect(markCompletedSteps("[DONE:1]", items)).toBe(false);
		expect(markCompletedSteps("nothing to report", items)).toBe(false);
	});
});

describe("renderProgressLines", () => {
	test("compact: header, up to three pending rows, hidden count", () => {
		const items = tasks(["done", true], ["two"], ["three"], ["four"], ["five"]);
		const lines = renderProgressLines(items, plainTheme, "compact");
		expect(lines).toEqual([
			"Plan: 1/5 complete",
			`☐ 2. two`,
			`☐ 3. three`,
			`☐ 4. four`,
			`… 1 more pending`,
		]);
		expect(COMPACT_PENDING_ROWS).toBe(3);
	});

	test("compact hides completed rows entirely", () => {
		const lines = renderProgressLines(tasks(["a", true], ["b", true], ["c"]), plainTheme, "compact");
		expect(lines).toEqual(["Plan: 2/3 complete", "☐ 3. c"]);
	});

	test("full: every step in order, completed rows checked", () => {
		const lines = renderProgressLines(tasks(["a", true], ["b"]), plainTheme, "full");
		expect(lines).toEqual(["Plan: 1/2 complete", "☑ 1. a", "☐ 2. b"]);
	});

	test("collapses newlines and tabs in task text", () => {
		const lines = renderProgressLines(normalizeTasks([{ text: "a\nb\tc" }]), plainTheme, "compact");
		expect(lines[1]).toBe("☐ 1. a b c");
	});

	test("empty list renders nothing", () => {
		expect(renderProgressLines([], plainTheme, "compact")).toEqual([]);
	});
});

describe("createProgressWidget", () => {
	test("renders snapshot rows for a width", () => {
		const widget = createProgressWidget(tasks(["a"]), plainTheme, "compact");
		expect(widget.render(60)).toEqual(["Plan: 0/1 complete", "☐ 1. a"]);
	});

	test("never exceeds the supplied width", () => {
		const widget = createProgressWidget(tasks(["a very long task subject that will not fit"]), plainTheme, "full");
		for (const line of widget.render(24)) {
			expect(stripAnsi(line).length).toBeLessThanOrEqual(24);
		}
	});

	test("returns no rows for zero width or an empty list", () => {
		expect(createProgressWidget(tasks(["a"]), plainTheme, "compact").render(0)).toEqual([]);
		expect(createProgressWidget([], plainTheme, "full").render(80)).toEqual([]);
	});

	test("invalidate exists so the widget satisfies the component contract", () => {
		expect(() => createProgressWidget(tasks(["a"]), plainTheme, "compact").invalidate()).not.toThrow();
	});
});
