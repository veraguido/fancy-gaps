# Fancy Gaps

A GNOME Shell extension that adds configurable pixel gaps around maximized and tiled windows. Works across multiple monitors and respects per-monitor work areas (panels, docks, struts).

## Features

- **Outer gaps** — space between windows and the screen edges (panel-aware per monitor)
- **Inner gaps** — space between two adjacent tiled windows
- Applies to **fully maximized** windows and **edge-tiled** (half-screen) windows
- Each setting can be toggled independently
- **Multi-monitor aware** — each window uses the work area of its own monitor
- Live settings changes (no shell restart needed)
- Preferences UI built with libadwaita (`gnome-extensions prefs` or GNOME Extensions app)

## Requirements

| Requirement | Version |
|---|---|
| GNOME Shell | 45 – 50 |
| GLib / GSettings | any recent |
| `glib-compile-schemas` | from `glib2-devel` / `libglib2.0-dev` |
| `gnome-extensions` CLI | ships with GNOME Shell |

## File layout

```
fancy-gaps/
├── metadata.json          Extension manifest
├── extension.js           Main extension logic (ESM)
├── prefs.js               Preferences window (libadwaita)
├── schemas/
│   └── org.gnome.shell.extensions.fancy-gaps.gschema.xml
├── Makefile               Build, install, reload helpers
└── README.md
```

## How it works

### Gap geometry

When a window is **fully maximized**, it is inset by the outer gap on all four sides:

```
┌─────────────────────────── work area ────────────────────────────┐
│  outer                                                  outer     │
│  ┌──────────────────────── window ──────────────────────────┐    │
│  │                                                          │outer│
│  │                                                          │     │
│  └──────────────────────────────────────────────────────────┘    │
│  outer                                                            │
└───────────────────────────────────────────────────────────────────┘
```

When a window is **edge-tiled** (left or right half), the outer gap applies to the screen edge and the inner gap is split between the two halves, so the space between them equals `inner`:

```
┌──────────────────────── work area ────────────────────────────┐
│  outer  ┌────── left ──────┐ inner ┌────── right ──────┐  outer│
│         │                  │       │                   │       │
│         │                  │       │                   │       │
│  outer  └──────────────────┘       └───────────────────┘  outer│
└───────────────────────────────────────────────────────────────┘
```

### Signal handling

The extension connects to each window's `size-changed`, `position-changed`, and `maximized` property notifications. When any of these fire, it defers the geometry correction to an idle callback so GNOME Shell has finished settling the tile/maximize operation first. A re-entrancy guard (`_busy` flag + a follow-up idle) prevents the `move_resize_frame()` call from triggering its own feedback loop.

### Multi-monitor

`window.get_work_area_for_monitor(window.get_monitor())` is used for every calculation. This automatically accounts for panels, docks, and struts on each monitor, and handles different resolutions and arrangements.

## Quick start

```bash
# 1. Clone / enter the repo
git clone https://github.com/guido-vera/fancy-gaps
cd fancy-gaps

# 2. Build and install
make install

# 3. Enable the extension
make enable

# 4a. Xorg: restart the shell in place
make reload

# 4b. Wayland: log out and back in

# 5. Open the preferences dialog
make prefs
```

## Makefile targets

| Target | Description |
|---|---|
| `make build` | Compile schemas and assemble `build/fancy-gaps@guido.local/` |
| `make install` | Build then copy to `~/.local/share/gnome-shell/extensions/` |
| `make uninstall` | Remove the installed extension |
| `make enable` | Enable via `gnome-extensions enable` |
| `make disable` | Disable via `gnome-extensions disable` |
| `make reload` | Restart GNOME Shell (Xorg only; log out/in on Wayland) |
| `make prefs` | Open the preferences dialog |
| `make logs` | Tail `journalctl` filtered to this extension |
| `make zip` | Pack a distributable `.shell-extension.zip` |
| `make clean` | Remove build artifacts |

## Settings

All settings live under the GSettings schema `org.gnome.shell.extensions.fancy-gaps`.

| Key | Type | Default | Description |
|---|---|---|---|
| `outer-gap` | integer (0–200) | `8` | Pixels between window and screen edge |
| `inner-gap` | integer (0–200) | `8` | Pixels between two adjacent tiled windows |
| `apply-to-maximized` | boolean | `true` | Apply gaps to fully maximized windows |
| `apply-to-tiled` | boolean | `true` | Apply gaps to edge-tiled windows |

You can also change them from the command line:

```bash
gsettings set org.gnome.shell.extensions.fancy-gaps outer-gap 12
gsettings set org.gnome.shell.extensions.fancy-gaps inner-gap 6
gsettings set org.gnome.shell.extensions.fancy-gaps apply-to-maximized true
gsettings set org.gnome.shell.extensions.fancy-gaps apply-to-tiled true
```

## Troubleshooting

**Windows snap back immediately after being resized manually**
The extension only touches windows that are in a maximized or tiled state. If a window keeps snapping, check whether GNOME considers it tiled (`vertically-maximized` flag set). You can disable `apply-to-tiled` in prefs as a workaround.

**Gaps look wrong after changing monitor layout**
The extension listens to `monitors-changed` and `workareas-changed` and reapplies all gaps automatically. If something looks off, toggling the extension off and on via `make disable && make enable` will reprocess all windows.

**Wayland: changes don't take effect**
On Wayland you must log out and back in after `make install` for the new extension files to be picked up by the shell. Hot-reload via D-Bus is not supported on Wayland.

**Checking logs**
```bash
make logs
# or directly:
journalctl -f -o cat /usr/bin/gnome-shell | grep -i fancy-gaps
```
