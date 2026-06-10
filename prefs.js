/* prefs.js
 *
 * Preferences window for Fancy Gaps, built with libadwaita.
 */

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class FancyGapsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'Gaps',
            icon_name: 'view-grid-symbolic',
        });
        window.add(page);

        const sizeGroup = new Adw.PreferencesGroup({
            title: 'Gap sizes',
            description: 'All values are in pixels.',
        });
        page.add(sizeGroup);

        sizeGroup.add(this._spinRow(settings, 'outer-gap', 'Outer gap',
            'Space between windows and the screen edges.'));
        sizeGroup.add(this._spinRow(settings, 'inner-gap', 'Inner gap',
            'Space between two adjacent tiled windows.'));

        const targetGroup = new Adw.PreferencesGroup({
            title: 'Apply to',
        });
        page.add(targetGroup);

        targetGroup.add(this._switchRow(settings, 'apply-to-maximized',
            'Maximized windows', 'Add a gap around fully maximized windows.'));
        targetGroup.add(this._switchRow(settings, 'apply-to-tiled',
            'Tiled windows', 'Add gaps around edge-tiled (half-screen) windows.'));
    }

    _spinRow(settings, key, title, subtitle) {
        const row = new Adw.SpinRow({
            title,
            subtitle,
            adjustment: new Gtk.Adjustment({
                lower: 0,
                upper: 200,
                step_increment: 1,
                page_increment: 10,
            }),
        });
        settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
        return row;
    }

    _switchRow(settings, key, title, subtitle) {
        const row = new Adw.SwitchRow({title, subtitle});
        settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        return row;
    }
}
