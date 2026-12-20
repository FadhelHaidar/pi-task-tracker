import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import taskTrackExtension from "../src/index.ts";

/** Minimal stand-in for ExtensionAPI: records registrations, replays handlers. */
function createFakePi() {
	const tools = new Map<string, any>();
	const commands = new Map<string, any>();
	const shortcuts = new Map<string, any>();
	const handlers = new Map<string, Array<(event: any, ctx: any) => unknown>>();
	const entries: Array<{ customType: string; data: unknown }> = [];

	const pi = {
		registerTool: (tool: any) => tools.set(tool.name, tool),
		registerCommand: (name: string, options: any) => commands.set(name, options),
		registerShortcut: (key: string, options: any) => shortcuts.set(key, options),
		on: (event: string, handler: (event: any, ctx: any) => unknown) => {
			handlers.set(event, [...(handlers.get(event) ?? []), handler]);
		},
		appendEntry: (customType: string, data: unknown) => entries.push({ customType, data }),
	};
	return {
		pi: pi as any,
		tools,
		commands,
		shortcuts,
		entries,
		async emit(event: string, payload: any, ctx: any) {
			for (const handler of handlers.get(event) ?? []) await handler(payload, ctx);
		},
	};
}

/** Minimal stand-in for ExtensionContext with a themed, recording UI. */
function createCtx(branch: unknown[] = []) {
	const widgets = new Map<string, string[] | undefined>();
	const statuses = new Map<string, string | undefined>();
	const notices: Array<{ message: string; type?: string }> = [];
	const theme = { fg: (_color: string, text: string) => text };

	const ctx = {
		hasUI: true,
		mode: "tui",
		ui: {
			theme,
			setWidget: (key: string, content: unknown) => {
				if (typeof content === "function") {
					const component = (content as any)({}, theme);
					widgets.set(key, [...component.render(80)]);
				} else {
					widgets.set(key, content as string[] | undefined);
				}
			},
			setStatus: (key: string, value: string | undefined) => statuses.set(key, value),
			notify: (message: string, type?: string) => notices.push({ message, type }),
		},
		sessionManager: { getBranch: () => branch },
	};

	return {
		ctx: ctx as any,
		widgets,
		statuses,
		notices,
		widget: () => widgets.get("pi-task-track"),
		status: () => statuses.get("pi-task-track"),
		lastNotice: () => notices.at(-1),
	};
}

let configPath: string;
let workspace: string;

beforeEach(() => {
	workspace = mkdtempSync(join(tmpdir(), "pi-task-track-"));
	configPath = join(workspace, "config.json");
	process.env.PI_TASK_TRACK_CONFIG = configPath;
});

afterEach(() => {
	rmSync(workspace, { recursive: true, force: true });
	delete process.env.PI_TASK_TRACK_CONFIG;
});

function setup(branch: unknown[] = []) {
	const harness = createFakePi();
	taskTrackExtension(harness.pi);
	const ui = createCtx(branch);
	return { ...harness, ...ui };
}

async function runTool(
	harness: ReturnType<typeof setup>,
	tasks: Array<{ text: string; done?: boolean }>,
	ctx = harness.ctx,
) {
	const tool = harness.tools.get("tasks")!;
	return tool.execute("call-1", { tasks }, undefined, undefined, ctx);
}

describe("registration", () => {
	test("registers the tasks tool, the command, and Alt+O", () => {
		const h = setup();
		expect([...h.tools.keys()]).toEqual(["tasks"]);
		expect([...h.commands.keys()]).toEqual(["task-tracker"]);
		expect([...h.shortcuts.keys()]).toEqual(["alt+o"]);
	});
});

describe("tasks tool", () => {
	test("renders the compact widget, footer count, and persists the list", async () => {
		const h = setup();
		const result = await runTool(h, [{ text: "inspect" }, { text: "extract", done: true }]);

		expect(h.widget()).toEqual(["Plan: 1/2 complete", "☐ 1. inspect"]);
		expect(h.status()).toBe("📋 1/2");
		expect((result.content[0] as { text: string }).text).toBe("Plan: 1/2 complete\n- [ ] 1. inspect");
		expect(h.entries.at(-1)).toEqual({
			customType: "pi-task-track",
			data: {
				tasks: [
					{ step: 1, text: "inspect", completed: false },
					{ step: 2, text: "extract", completed: true },
				],
			},
		});
	});

	test("replaces the list on every call instead of appending", async () => {
		const h = setup();
		await runTool(h, [{ text: "a" }, { text: "b" }]);
		await runTool(h, [{ text: "b" }]);
		expect(h.widget()).toEqual(["Plan: 0/1 complete", "☐ 1. b"]);
		expect(h.status()).toBe("📋 0/1");
	});

	test("an empty list clears widget and footer but keeps them registered", async () => {
		const h = setup();
		await runTool(h, [{ text: "a" }]);
		await runTool(h, []);
		expect(h.widget()).toBeUndefined();
		expect(h.status()).toBeUndefined();
	});

	test("caps compact output at three pending rows with a hidden count", async () => {
		const h = setup();
		await runTool(h, [1, 2, 3, 4, 5].map((n) => ({ text: `step ${n}` })));
		expect(h.widget()).toEqual([
			"Plan: 0/5 complete",
			"☐ 1. step 1",
			"☐ 2. step 2",
			"☐ 3. step 3",
			"… 2 more pending",
		]);
	});

	test("an all-done result still echoes the finished steps", async () => {
		const h = setup();
		const result = await runTool(h, [{ text: "a", done: true }, { text: "b", done: true }]);
		expect((result.content[0] as { text: string }).text).toBe(
			"Plan: 2/2 complete — all steps done.\n- [x] 1. a\n- [x] 2. b",
		);
	});
});

describe("turn_end progress", () => {
	test("[DONE:n] ticks the step, redraws, and persists without a tool call", async () => {
		const h = setup();
		await runTool(h, [{ text: "a" }, { text: "b" }]);

		await h.emit(
			"turn_end",
			{ message: { role: "assistant", content: [{ type: "text", text: "did b [DONE:2]" }] } },
			h.ctx,
		);

		expect(h.widget()).toEqual(["Plan: 1/2 complete", "☐ 1. a"]);
		expect(h.status()).toBe("📋 1/2");
		expect((h.entries.at(-1)!.data as { tasks: Array<{ completed: boolean }> }).tasks.map((t) => t.completed)).toEqual([
			false,
			true,
		]);
	});

	test("ignores turns with no markers or no tracked tasks", async () => {
		const h = setup();
		const before = h.entries.length;
		await h.emit("turn_end", { message: { role: "assistant", content: [{ type: "text", text: "[DONE:1]" }] } }, h.ctx);
		expect(h.entries.length).toBe(before);

		await runTool(h, [{ text: "a" }]);
		const afterTool = h.entries.length;
		await h.emit("turn_end", { message: { role: "assistant", content: [{ type: "text", text: "no markers" }] } }, h.ctx);
		expect(h.entries.length).toBe(afterTool);
	});
});

describe("mode control", () => {
	test("/task-tracker full persists the preference and shows every row", async () => {
		const h = setup();
		await runTool(h, [{ text: "a" }, { text: "b", done: true }]);

		await h.commands.get("task-tracker").handler("full", h.ctx);

		expect(h.widget()).toEqual(["Plan: 1/2 complete", "☐ 1. a", "☑ 2. b"]);
		expect(JSON.parse(readFileSync(configPath, "utf-8"))).toEqual({ widgetMode: "full" });
		expect(h.lastNotice()?.message).toContain("full");
	});

	test("off hides the widget but keeps the footer count", async () => {
		const h = setup();
		await runTool(h, [{ text: "a" }]);

		await h.commands.get("task-tracker").handler("off", h.ctx);

		expect(h.widget()).toBeUndefined();
		expect(h.status()).toBe("📋 0/1");
		expect(h.lastNotice()?.message).toContain("footer count unchanged");
	});

	test("Alt+O cycles off → compact → full → off", async () => {
		const h = setup();
		await runTool(h, [{ text: "a" }]);
		await h.commands.get("task-tracker").handler("off", h.ctx);
		const shortcut = h.shortcuts.get("alt+o")!.handler;

		await shortcut(h.ctx);
		expect(h.widget()).toEqual(["Plan: 0/1 complete", "☐ 1. a"]);
		expect(JSON.parse(readFileSync(configPath, "utf-8")).widgetMode).toBe("compact");

		await shortcut(h.ctx);
		expect(JSON.parse(readFileSync(configPath, "utf-8")).widgetMode).toBe("full");

		await shortcut(h.ctx);
		expect(h.widget()).toBeUndefined();
		expect(JSON.parse(readFileSync(configPath, "utf-8")).widgetMode).toBe("off");
	});

	test("status and unknown arguments do not change the mode", async () => {
		const h = setup();
		await h.commands.get("task-tracker").handler("status", h.ctx);
		expect(h.lastNotice()?.message).toContain("compact (no tasks)");

		await h.commands.get("task-tracker").handler("bogus", h.ctx);
		expect(h.lastNotice()?.message).toBe("Usage: /task-tracker [off|compact|full|on|toggle|status]");
	});

	test("a saved mode is honoured by the next instance", async () => {
		const first = setup();
		await first.commands.get("task-tracker").handler("off", first.ctx);

		const second = setup();
		await runTool(second, [{ text: "a" }]);
		expect(second.widget()).toBeUndefined();
		expect(second.status()).toBe("📋 0/1");
	});
});

describe("session lifecycle", () => {
	test("session_start restores the newest persisted list", async () => {
		const branch = [
			{ type: "custom", customType: "pi-task-track", data: { tasks: [{ step: 1, text: "old", completed: false }] } },
			{ type: "custom", customType: "other", data: {} },
			{
				type: "custom",
				customType: "pi-task-track",
				data: {
					tasks: [
						{ step: 1, text: "restored", completed: true },
						{ step: 2, text: "next", completed: false },
					],
				},
			},
		];
		const h = setup(branch);

		await h.emit("session_start", { type: "session_start", reason: "resume" }, h.ctx);

		expect(h.widget()).toEqual(["Plan: 1/2 complete", "☐ 2. next"]);
	});

	test("restore renumbers and drops malformed entries", async () => {
		const branch = [
			{
				type: "custom",
				customType: "pi-task-track",
				data: { tasks: [{ text: "kept" }, { text: "  " }, { text: "also kept", completed: true }, null] },
			},
		];
		const h = setup(branch);

		await h.emit("session_tree", { type: "session_tree" }, h.ctx);

		expect(h.widget()).toEqual(["Plan: 1/2 complete", "☐ 1. kept"]);
	});

	test("session_shutdown clears the widget", async () => {
		const h = setup();
		await runTool(h, [{ text: "a" }]);
		await h.emit("session_shutdown", { type: "session_shutdown", reason: "quit" }, h.ctx);
		expect(h.widget()).toBeUndefined();
	});
});
