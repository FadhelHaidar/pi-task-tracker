import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import {
	DEFAULT_TRACKER_MODE,
	getTrackerConfigPath,
	loadTrackerConfig,
	resolveTrackerMode,
	saveTrackerConfig,
} from "../src/config.ts";

let workspace: string;
let savedOverride: string | undefined;

beforeEach(() => {
	workspace = mkdtempSync(join(tmpdir(), "pi-task-track-config-"));
	savedOverride = process.env.PI_TASK_TRACK_CONFIG;
	delete process.env.PI_TASK_TRACK_CONFIG;
});

afterEach(() => {
	rmSync(workspace, { recursive: true, force: true });
	if (savedOverride === undefined) {
		delete process.env.PI_TASK_TRACK_CONFIG;
	} else {
		process.env.PI_TASK_TRACK_CONFIG = savedOverride;
	}
});

describe("getTrackerConfigPath", () => {
	test("uses trimmed PI_TASK_TRACK_CONFIG when set", () => {
		process.env.PI_TASK_TRACK_CONFIG = "  /tmp/custom-tracker.json  ";
		expect(getTrackerConfigPath()).toBe("/tmp/custom-tracker.json");
	});

	test("defaults to pi-task-track.json in Pi's agent dir", () => {
		process.env.PI_TASK_TRACK_CONFIG = "   ";
		expect(getTrackerConfigPath()).toBe(join(getAgentDir(), "pi-task-track.json"));
	});
});

describe("resolveTrackerMode", () => {
	test("accepts valid modes and falls back to default for everything else", () => {
		expect(resolveTrackerMode("off")).toBe("off");
		expect(resolveTrackerMode("compact")).toBe("compact");
		expect(resolveTrackerMode("full")).toBe("full");
		expect(resolveTrackerMode("invalid")).toBe(DEFAULT_TRACKER_MODE);
		expect(resolveTrackerMode(42)).toBe(DEFAULT_TRACKER_MODE);
		expect(resolveTrackerMode(undefined)).toBe(DEFAULT_TRACKER_MODE);
	});
});

describe("loadTrackerConfig / saveTrackerConfig", () => {
	test("falls back to default when file is missing, invalid JSON, or has an unknown mode", () => {
		expect(loadTrackerConfig(join(workspace, "missing.json"))).toEqual({ widgetMode: DEFAULT_TRACKER_MODE });

		const badJson = join(workspace, "bad.json");
		writeFileSync(badJson, "{not json", "utf-8");
		expect(loadTrackerConfig(badJson)).toEqual({ widgetMode: DEFAULT_TRACKER_MODE });

		const unknownMode = join(workspace, "unknown.json");
		writeFileSync(unknownMode, JSON.stringify({ widgetMode: "expanded" }), "utf-8");
		expect(loadTrackerConfig(unknownMode)).toEqual({ widgetMode: DEFAULT_TRACKER_MODE });
	});

	test("creates parent directories and round-trips a saved mode", () => {
		const path = join(workspace, "nested", "dir", "config.json");
		expect(saveTrackerConfig({ widgetMode: "full" }, path)).toBe(true);
		expect(loadTrackerConfig(path)).toEqual({ widgetMode: "full" });
	});

	test("returns false and removes the temp file when saving fails", () => {
		const directoryTarget = join(workspace, "as-dir");
		mkdirSync(directoryTarget);
		expect(saveTrackerConfig({ widgetMode: "off" }, directoryTarget)).toBe(false);
		expect(readdirSync(workspace)).toEqual(["as-dir"]);
	});
});
