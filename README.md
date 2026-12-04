# pi-task-tracker

A compact task tracker for the [Pi coding agent](https://github.com/earendil-works/pi): the execution tracker from
[pi-plannotator-compact](../pi-plannotator-compact), with plan mode, browser review, annotations and the todo-file
mirror removed.

```
Plan: 1/3 complete
☐ 2. Extract tracker
☐ 3. Verify in Pi
```

## What it does

| Surface | Behavior |
| --- | --- |
| `tasks` tool | The agent publishes the whole task list in one call; steps are numbered from 1 in list order. |
| Progress widget | Above the editor. **Compact** (default): count, up to three pending steps, hidden-step count. **Full**: every step, completed rows checked and muted. |
| Footer status | `📋 2/5` for as long as the list is non-empty, including in `off` mode. |
| `[DONE:n]` markers | Tick finished steps in an assistant reply without resending the list. |
| `/task-tracker` | `off`, `compact`, `full`, `toggle`, `status`. |
| **[Alt+O](#)** | Cycles `off → compact → full → off`. |
Mode is persisted to `~/.pi/agent/pi-task-track.json` (override the path with `PI_TASK_TRACK_CONFIG`).
Task state is stored in the session as a `pi-task-track` custom entry, so it survives `/reload`, resume and branch
switches without entering the model's context.

## Install

Local checkout:

```bash
pi install ~/extensions-pi/pi-task-tracker
# or load it for one run:
pi -e ~/extensions-pi/pi-task-tracker/index.ts
```

Restart Pi or run `/reload` afterwards. Remove with `pi remove ~/extensions-pi/pi-task-tracker`.

### Coexistence with another todo extension

This package registers the `tasks` tool only. If you also run
[`@99percentpeople/pi-todo`](https://www.npmjs.com/package/@99percentpeople/pi-todo), the model sees **two** task
tools and Pi renders **two** widgets above the editor. Pick one:

```bash
pi remove npm:@99percentpeople/pi-todo
```

## The tool

```ts
tasks({
  tasks: [
    { text: "Inspect the repo" },          // pending
    { text: "Extract the tracker", done: true },
  ],
})
```

The list is authoritative on every call: include the tasks to keep, in plan order; omitted tasks are deleted; `[]`
clears the tracker. Steps are renumbered from 1 each call, which is also how `[DONE:n]` refers to them.

The agent is instructed to call `tasks` before 3+ step work, tick steps with `[DONE:n]` as they finish, and set
`done: true` only after implementation and verification.

## What was removed

Everything that was not the tracker: planning phase and plan-file review, the browser review server, annotations,
review/annotate commands, the `plannotator` tool, auto-reload/keymap fixes, and the `.pi/todos` provider mirror.
Leftovers kept on purpose: the compact/full renderer, the three-pending-row window, the footer count that outlives
the widget, and the off → compact → full cycle (moved from Alt+T to Alt+O).

## Development

```bash
bun test          # 35 tests: model, renderer, tool wiring, modes, restore
bun run typecheck # tsc --noEmit
```

Layout: `tracker.ts` (model + widget, no Pi runtime state), `config.ts` (mode preference), `index.ts` (tool, events,
commands).

`node_modules/@earendil-works/*` and `typebox` are symlinks to the globally installed Pi packages in this checkout, so
no install step is needed locally; a published package resolves them as peer dependencies.
