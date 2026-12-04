# pi-task-tracker

pi-task-tracker is an extension for the [Pi coding agent](https://github.com/earendil-works/pi).
The agent writes the plan. The extension shows the progress above the editor.

```
Plan: 1/3 complete
☐ 2. Extract the tracker
☐ 3. Test the tracker in Pi
```

## Requirements

pi-task-tracker needs the Pi coding agent. It uses the packages that Pi supplies. You do not install other packages.

## Install

Type this command:

```bash
pi install git:github.com/FadhelHaidar/pi-task-tracker
```

Then restart Pi. Or type `/reload`.

The full URL does the same job:

```bash
pi install https://github.com/FadhelHaidar/pi-task-tracker
```

To try the extension for one run only, type:

```bash
pi -e git:github.com/FadhelHaidar/pi-task-tracker
```

## Use

The agent calls the `tasks` tool before work with three or more steps. The task list then appears above the editor.
The agent marks a finished step with a `[DONE:n]` marker in its reply. The list changes immediately.

The extension saves the list in your session. The list comes back after `/reload`, after a resume, or after you move to
another branch.

### Modes

| Mode | The widget shows |
| --- | --- |
| `off` | No widget. The footer count stays. |
| `compact` | The count and up to three open steps. This is the default mode. |
| `full` | All steps. A finished step has a check mark and a dim color. |

### Commands and keys

| Command or key | Result |
| --- | --- |
| `/task-tracker status` | Shows the current mode and the count. |
| `/task-tracker off` | Sets the mode to `off`. |
| `/task-tracker compact` | Sets the mode to `compact`. |
| `/task-tracker full` | Sets the mode to `full`. |
| `/task-tracker on` | Sets the mode to `compact`. |
| `/task-tracker toggle` | Sets the next mode. |
| <kbd>Alt</kbd> + <kbd>O</kbd> | Sets the next mode in this order: `off`, `compact`, `full`, `off`. |

If you do not write a mode after `/task-tracker`, the command sets the next mode.

### The footer count

The extension shows `📋 2/5` in the footer while the task list is not empty. The count stays in all modes, also in `off`
mode. Thus you always know that a plan is active.

## Settings

The extension saves the mode in this file:

```
~/.pi/agent/pi-task-track.json
```

```json
{
  "widgetMode": "compact"
}
```

Use one of these values: `off`, `compact`, `full`.

If the file is not there, or the value is not correct, the extension uses `compact`.

To use a different file, set the environment variable `PI_TASK_TRACK_CONFIG` to the full path of the file.

## Update

Type this command:

```bash
pi update git:github.com/FadhelHaidar/pi-task-tracker
```

## Remove

Type this command:

```bash
pi remove git:github.com/FadhelHaidar/pi-task-tracker
```

## Troubleshooting

### Two task widgets appear

You have a different task extension installed. Pi shows the widget of each extension. Remove one of them:

```bash
pi list
pi remove npm:@99percentpeople/pi-todo
```

### The mode is not saved

Pi cannot write to `~/.pi/agent`. The new mode applies to the current session only. Make sure that you can write to
`~/.pi/agent/pi-task-track.json`.
