/**
 * Widget-mode preference.
 *
 * Only one setting survives the teardown: the tracker mode. It lives next to
 * Pi's own agent files so it is per-machine but session-independent, matching
 * how Plannotator persisted `piProgressWidgetMode` in its config file.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { TRACKER_MODE_ORDER, type TrackerMode } from "./tracker.ts";

export interface TrackerConfig {
	widgetMode: TrackerMode;
}

export const DEFAULT_TRACKER_MODE: TrackerMode = "compact";

export function getTrackerConfigPath(): string {
	// Escape hatch for tests and portable installs; unset in normal use.
	const override = process.env.PI_TASK_TRACK_CONFIG?.trim();
	if (override) return override;
	return join(getAgentDir(), "pi-task-track.json");
}

/** Hand-edited or legacy values fall back to compact. */
export function resolveTrackerMode(value: unknown): TrackerMode {
	return typeof value === "string" && (TRACKER_MODE_ORDER as ReadonlyArray<string>).includes(value)
		? (value as TrackerMode)
		: DEFAULT_TRACKER_MODE;
}

export function loadTrackerConfig(path: string = getTrackerConfigPath()): TrackerConfig {
	try {
		const raw = JSON.parse(readFileSync(path, "utf-8")) as { widgetMode?: unknown };
		return { widgetMode: resolveTrackerMode(raw.widgetMode) };
	} catch {
		return { widgetMode: DEFAULT_TRACKER_MODE };
	}
}

/**
 * Write the preference atomically. Returns false instead of throwing: a
 * tracker that cannot save its mode still tracks, it just forgets on restart.
 */
export function saveTrackerConfig(config: TrackerConfig, path: string = getTrackerConfigPath()): boolean {
	const tempPath = `${path}.${process.pid}.tmp`;
	try {
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(tempPath, `${JSON.stringify(config, null, 2)}\n`, "utf-8");
		renameSync(tempPath, path);
		return true;
	} catch {
		return false;
	}
}
