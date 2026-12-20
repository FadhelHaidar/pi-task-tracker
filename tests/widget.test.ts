import { describe, expect, test } from "bun:test";
import { normalizeTasks, type TaskItem } from "../src/tasks.ts";
import { COMPACT_PENDING_ROWS, createProgressWidget, PLAIN_THEME, renderProgressLines } from "../src/widget.ts";

function tasks(...spec: Array<[string, boolean?]>): TaskItem[] {
	return normalizeTasks(spec.map(([text, done]) => ({ text, done })));
}

function stripAnsi(line: string): string {
	return line.replace(/\x1b\[[0-9;]*m/g, "");
}

describe("renderProgressLines", () => {
	test("compact: header, up to three pending rows, hidden count", () => {
		const items = tasks(["done", true], ["two"], ["three"], ["four"], ["five"]);
		const lines = renderProgressLines(items, PLAIN_THEME, "compact");
		expect(lines).toEqual([
			"Plan: 1/5 complete",
			"☐ 2. two",
			"☐ 3. three",
			"☐ 4. four",
			"… 1 more pending",
		]);
		expect(COMPACT_PENDING_ROWS).toBe(3);
	});

	test("compact hides completed rows entirely", () => {
		const lines = renderProgressLines(tasks(["a", true], ["b", true], ["c"]), PLAIN_THEME, "compact");
		expect(lines).toEqual(["Plan: 2/3 complete", "☐ 3. c"]);
	});

	test("full: every step in order, completed rows checked", () => {
		const lines = renderProgressLines(tasks(["a", true], ["b"]), PLAIN_THEME, "full");
		expect(lines).toEqual(["Plan: 1/2 complete", "☑ 1. a", "☐ 2. b"]);
	});

	test("collapses newlines and tabs in task text", () => {
		const lines = renderProgressLines(normalizeTasks([{ text: "a\nb\tc" }]), PLAIN_THEME, "compact");
		expect(lines[1]).toBe("☐ 1. a b c");
	});

	test("empty list renders nothing", () => {
		expect(renderProgressLines([], PLAIN_THEME, "compact")).toEqual([]);
	});
});

describe("createProgressWidget", () => {
	test("renders snapshot rows for a width", () => {
		const widget = createProgressWidget(tasks(["a"]), PLAIN_THEME, "compact");
		expect(widget.render(60)).toEqual(["Plan: 0/1 complete", "☐ 1. a"]);
	});

	test("never exceeds the supplied width", () => {
		const widget = createProgressWidget(tasks(["a very long task subject that will not fit"]), PLAIN_THEME, "full");
		for (const line of widget.render(24)) {
			expect(stripAnsi(line).length).toBeLessThanOrEqual(24);
		}
	});

	test("returns no rows for zero width or an empty list", () => {
		expect(createProgressWidget(tasks(["a"]), PLAIN_THEME, "compact").render(0)).toEqual([]);
		expect(createProgressWidget([], PLAIN_THEME, "full").render(80)).toEqual([]);
	});

	test("invalidate exists so the widget satisfies the component contract", () => {
		expect(() => createProgressWidget(tasks(["a"]), PLAIN_THEME, "compact").invalidate()).not.toThrow();
	});
});
