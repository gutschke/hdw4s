// The orange "screen is being shared" button, as a log out button.
//
// An hdw4s desktop exists only to be streamed, so it is always "shared" and
// stopping that means nothing. Here a click asks, and Yes logs out. The click
// itself is the request: that the sharing ended is never taken for one, because
// it also ends when the stream restarts or the desktop stops.
//
// GNOME's own button comes back whenever this cannot speak for it: when someone
// besides our stream shares the screen, when logging out is locked down, when
// this is turned off, and when the button is not the one this was written for
// (js/ui/status/remoteAccess.js of GNOME Shell 50).

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

// What our stream holds: one remote desktop session and one screen cast.
const OUR_HANDLES = 2;

// Logout()'s mode "no confirmation": GNOME still asks if a program objects.
const LOGOUT_NO_CONFIRMATION = 1;

// A second Logout() while the first is under way cuts short the 10 s programs
// have to save, so clicks are ignored for a little longer than that. A moment in
// time, not a flag: if the logout comes to nothing, the button works again.
const LEAVING_US = 15 * GLib.USEC_PER_SEC;

export default class LogoutButton extends Extension {
    enable() {
        const button = Main.panel.statusArea.screenSharing;
        const icons = button?._box?.get_children() ?? [];
        const shared = icons.find(i => i.icon_name === 'screen-shared-symbolic');
        const stop = icons.find(i => i.icon_name === 'screencast-stop-symbolic');
        // All of it before anything is changed.
        if (!shared || !stop || !(button._handles instanceof Set) ||
            typeof button._sync !== 'function' ||
            typeof button._stopSharing !== 'function' ||
            typeof button._clickGesture?.set_recognize_on_press !== 'function')
            throw new Error('GNOME\'s sharing button has changed; it is left as it is');

        this._button = button;
        this._shared = shared;
        this._stop = stop;
        this._name = button.accessible_name;
        this._isLogout = false;
        this._leavingUntil = 0;

        this._lockdown = new Gio.Settings({schema_id: 'org.gnome.desktop.lockdown'});
        this._lockdown.connectObject('changed::disable-log-out', () => this._sync(), this);
        // GNOME's own question was answered; after Cancel the button is needed.
        Main.endSessionDialog?.connectObject('closed', () => (this._leavingUntil = 0), this);

        this._injections = new InjectionManager();
        this._injections.overrideMethod(button, '_sync', original => () => {
            original.call(button);
            this._sync();
        });
        this._injections.overrideMethod(button, '_stopSharing', original => () => {
            if (this._isLogout)
                this._ask();
            else
                original.call(button);
        });
        this._sync();
    }

    disable() {
        this._injections.clear();
        this._injections = null;
        this._show(false);
        Main.endSessionDialog?.disconnectObject(this);
        this._lockdown.disconnectObject(this);
        this._lockdown = null;
        this._dialog?.destroy();
        this._dialog = null;
        this._button = this._shared = this._stop = null;
    }

    _sync() {
        this._show(this._button._handles.size <= OUR_HANDLES &&
            !this._lockdown.get_boolean('disable-log-out'));
    }

    _show(isLogout) {
        if (this._isLogout === isLogout)
            return;
        this._isLogout = isLogout;
        this._shared.visible = !isLogout;
        this._stop.icon_name = isLogout ? 'system-log-out-symbolic' : 'screencast-stop-symbolic';
        // GNOME's own words, where it has them, in the desktop's language.
        this._button.accessible_name = isLogout ? C_('button', 'Log Out') : this._name;
        // GNOME acts as the mouse button goes down; a question can wait for a click.
        this._button._clickGesture.set_recognize_on_press(!isLogout);
    }

    _ask() {
        if (this._dialog || GLib.get_monotonic_time() < this._leavingUntil)
            return;

        // Set by hdw4s-session for a desktop that keeps nothing.
        const description = GLib.getenv('HDW4S_LOGOUT_DESTROYS') === '1'
            ? 'This desktop and everything in it will be destroyed.'
            : 'Programs in this desktop will be closed. Save your work first.';

        const dialog = new ModalDialog.ModalDialog();
        dialog.connect('destroy', () => {
            if (this._dialog === dialog)
                this._dialog = null;
        });
        this._dialog = dialog;
        dialog.contentLayout.add_child(
            new Dialog.MessageDialogContent({title: 'Log out?', description}));
        dialog.setButtons([{
            label: _('Cancel'),
            action: () => dialog.close(),
            key: Clutter.KEY_Escape,
            default: true,
        }, {
            label: C_('button', 'Log Out'),
            action: () => {
                dialog.close();
                this._logOut();
            },
        }]);
        dialog.open();
    }

    _logOut() {
        this._leavingUntil = GLib.get_monotonic_time() + LEAVING_US;
        Gio.DBus.session.call(
            'org.gnome.SessionManager', '/org/gnome/SessionManager',
            'org.gnome.SessionManager', 'Logout',
            new GLib.Variant('(u)', [LOGOUT_NO_CONFIRMATION]),
            null, Gio.DBusCallFlags.NONE, -1, null,
            (bus, result) => {
                try {
                    bus.call_finish(result);
                } catch (e) {
                    this._leavingUntil = 0;
                    Main.notifyError('Could not log out', e.message);
                }
            });
    }
}
