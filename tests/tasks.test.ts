import { describe, expect, test } from "bun:test";
import {
	extractDoneSteps,
	formatRemainingTasks,
	formatTaskCounts,
	markCompletedSteps,
	normalizeTasks,
	sanitizeTasks,
	taskDisplayText,
	type TaskItem,
} from "../src/tasks.ts";

function tasks(...spec: Array<[string, boolean?]>): TaskItem[] {
	return normalizeTasks(spec.map(([text, done]) => ({ text, done })));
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

describe("sanitizeTasks", () => {
	test("keeps valid entries, trims text, renumbers from 1, and defaults completed to false", () => {
		expect(
			sanitizeTasks([
				{ text: "  kept  " },
				{ text: "   " },
				null,
				{ text: "done", completed: true },
				{ text: "truthy", completed: "yes" },
			]),
		).toEqual([
			{ step: 1, text: "kept", completed: false },
			{ step: 2, text: "done", completed: true },
			{ step: 3, text: "truthy", completed: false },
		]);
	});

	test("returns an empty list for non-array input", () => {
		expect(sanitizeTasks(null)).toEqual([]);
		expect(sanitizeTasks({ text: "nope" })).toEqual([]);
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
