/* extension.js — Fancy Gaps
 *
 * Strategy:
 *   1. Connect to each window's notify::maximized-{horizontally,vertically}.
 *   2. On each notification, defer to an idle so Mutter finishes settling the
 *      maximize/tile operation before we intervene.
 *   3. In the idle: unmaximize the window first (Mutter ignores move_resize_frame
 *      on a window that still carries maximize flags), then immediately resize it
 *      to the gap-inset rect.
 *   4. A _busy flag + a follow-up idle prevent the unmaximize() call we trigger
 *      from recursing back into the handler.
 *
 * Multi-monitor: window.get_work_area_for_monitor(window.get_monitor()) gives
 * the correct per-monitor work area on every connected display.
 *
 * GNOME 45+ note: Meta.Window.get_maximized() was removed; we use the
 * maximized_horizontally / maximized_vertically boolean properties instead.
 */

import Meta from 'gi://Meta';
import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export default class FancyGapsExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._loadSettings();

        // Map<Meta.Window, number[]> — signal handler IDs per window.
        this._windowSignals = new Map();
        // Re-entrancy guard: true while we are inside unmaximize()+move_resize_frame().
        this._busy = false;

        this._settingsChangedId = this._settings.connect('changed', () => {
            this._loadSettings();
            this._applyAll();
        });

        this._windowCreatedId = global.display.connect('window-created',
            (_d, win) => this._trackWindow(win));

        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed',
            () => this._applyAll());
        this._workareasChangedId = global.display.connect('workareas-changed',
            () => this._applyAll());

        for (const actor of global.get_window_actors())
            this._trackWindow(actor.meta_window);

        this._applyAll();
    }

    disable() {
        if (this._settingsChangedId)
            this._settings.disconnect(this._settingsChangedId);
        if (this._windowCreatedId)
            global.display.disconnect(this._windowCreatedId);
        if (this._monitorsChangedId)
            Main.layoutManager.disconnect(this._monitorsChangedId);
        if (this._workareasChangedId)
            global.display.disconnect(this._workareasChangedId);

        for (const [win, ids] of this._windowSignals) {
            for (const id of ids)
                win.disconnect(id);
        }
        this._windowSignals.clear();
        this._windowSignals = null;
        this._settings = null;
    }

    _loadSettings() {
        this._outerGap = this._settings.get_int('outer-gap');
        this._innerGap = this._settings.get_int('inner-gap');
        this._applyMaximized = this._settings.get_boolean('apply-to-maximized');
        this._applyTiled = this._settings.get_boolean('apply-to-tiled');
    }

    _trackWindow(win) {
        if (!win || this._windowSignals?.has(win))
            return;

        const ids = [
            win.connect('notify::maximized-horizontally', () => this._queueApply(win)),
            win.connect('notify::maximized-vertically', () => this._queueApply(win)),
            win.connect('unmanaging', () => this._untrackWindow(win)),
        ];
        this._windowSignals.set(win, ids);

        // Apply to any window that is already maximized/tiled when we start.
        this._queueApply(win);
    }

    _untrackWindow(win) {
        const ids = this._windowSignals?.get(win);
        if (!ids) return;
        for (const id of ids)
            win.disconnect(id);
        this._windowSignals.delete(win);
    }

    _applyAll() {
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            if (!this._windowSignals) return GLib.SOURCE_REMOVE;
            for (const win of this._windowSignals.keys())
                this._apply(win);
            return GLib.SOURCE_REMOVE;
        });
    }

    _queueApply(win) {
        // Skip signals triggered by our own unmaximize() call.
        if (this._busy) return;

        // Defer so Mutter finishes repositioning the window first.
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            if (this._windowSignals?.has(win))
                this._apply(win);
            return GLib.SOURCE_REMOVE;
        });
    }

    _isManageable(win) {
        try {
            return win &&
                win.get_window_type() === Meta.WindowType.NORMAL &&
                !win.is_override_redirect() &&
                !win.is_fullscreen();
        } catch {
            return false;
        }
    }

    _apply(win) {
        if (this._busy) return;
        if (!this._isManageable(win)) return;

        let maxH, maxV;
        try {
            // Use boolean properties — Meta.Window.get_maximized() was removed in GNOME 47.
            maxH = win.maximized_horizontally;
            maxV = win.maximized_vertically;
        } catch {
            return;
        }

        const isMaximized = maxH && maxV;
        const isTiled = maxV && !maxH;

        if (!isMaximized && !isTiled) return;

        const monitor = win.get_monitor();
        if (monitor < 0) return;
        const wa = win.get_work_area_for_monitor(monitor);

        const outer = this._outerGap;
        const inner = this._innerGap;
        let target;

        if (isMaximized) {
            if (!this._applyMaximized) return;
            target = {
                x: wa.x + outer,
                y: wa.y + outer,
                width: wa.width - 2 * outer,
                height: wa.height - 2 * outer,
            };
        } else {
            // GNOME tiling sets only maximized_vertically and positions the window
            // at the left or right half of the work area.
            if (!this._applyTiled) return;
            const frame = win.get_frame_rect();
            const half = Math.floor(wa.width / 2);
            const innerHalf = Math.floor(inner / 2);
            const isLeft = (frame.x + frame.width / 2) < (wa.x + wa.width / 2);

            if (isLeft) {
                target = {
                    x: wa.x + outer,
                    y: wa.y + outer,
                    width: half - outer - innerHalf,
                    height: wa.height - 2 * outer,
                };
            } else {
                target = {
                    x: wa.x + half + innerHalf,
                    y: wa.y + outer,
                    width: wa.width - half - outer - innerHalf,
                    height: wa.height - 2 * outer,
                };
            }
        }

        if (target.width <= 0 || target.height <= 0) return;

        // Idempotency check — also breaks the feedback loop if Mutter re-triggers
        // a size-changed after our own move_resize_frame.
        const cur = win.get_frame_rect();
        if (cur.x === target.x && cur.y === target.y &&
            cur.width === target.width && cur.height === target.height)
            return;

        this._busy = true;
        try {
            // Unmaximize first: Mutter will not honour move_resize_frame on a
            // window that still has maximize flags set — it keeps snapping it back.
            win.unmaximize(Meta.MaximizeFlags.BOTH);
            win.move_resize_frame(false, target.x, target.y, target.width, target.height);
        } catch (e) {
            logError(e, '[FancyGaps] resize failed');
        } finally {
            // Release the guard on the next idle so the notify signals that
            // unmaximize() fires are safely ignored.
            GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._busy = false;
                return GLib.SOURCE_REMOVE;
            });
        }
    }
}
