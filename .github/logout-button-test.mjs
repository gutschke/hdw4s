// Runs the log out button's extension, unmodified, against a stand-in for GNOME
// Shell, and prints what one scenario came to. tests.sh compares the lines.
//
//   node logout-button-test.mjs <extension.js> <scenario>
//
// Stood in for: everything of the shell. The button has the shape of
// ScreenSharingIndicator in js/ui/status/remoteAccess.js of GNOME Shell 50.1; that
// the installed shell still has it, only a live desktop can show.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const [source, scenario] = process.argv.slice(2);

class Emitter {
    handlers = [];
    connect(name, f) { this.handlers.push({name, f}); }
    connectObject(name, f, owner) { this.handlers.push({name, f, owner}); }
    disconnectObject(owner) { this.handlers = this.handlers.filter(h => h.owner !== owner); }
    emit(name) { for (const h of [...this.handlers]) if (h.name === name) h.f(); }
}

class Button {
    accessible_name = 'Stop Screen Sharing';
    icons = [{icon_name: 'screen-shared-symbolic', visible: true},
        {icon_name: 'screencast-stop-symbolic', visible: true}];
    _box = {get_children: () => this.icons};
    _handles = new Set();
    _clickGesture = {onPress: true, set_recognize_on_press(v) { this.onPress = v; }};
    share(name) { this._handles.add(name); this._sync(); }
    closed(name) { this._handles.delete(name); this._sync(); }
    click() { this._stopSharing(); }
    _sync() {}
    _stopSharing() { for (const h of [...this._handles]) { world.stopped.push(h); this.closed(h); } }
    get look() {
        return [this.icons.filter(i => i.visible).map(i => i.icon_name).join('+'),
            this.accessible_name, this._clickGesture.onPress ? 'press' : 'click'].join(', ');
    }
}

class ModalDialog extends Emitter {
    text = '';
    contentLayout = {add_child: c => (this.text = `${c.title} ${c.description}`)};
    setButtons(b) { this.buttons = b; }
    open() { world.questions.push(this); return true; }
    close() { this.destroy(); }
    destroy() {
        world.questions = world.questions.filter(q => q !== this);
        this.emit('destroy');
    }
    press(label) { this.buttons.find(b => b.label === label).action(); }
}

const world = globalThis.world = {
    stopped: [], questions: [], calls: [], errors: [], now: 1e9, locked: false, env: {},
    button: new Button(), endSessionDialog: new Emitter(), settings: null,
    Emitter, ModalDialog,
};
globalThis._ = s => s;
globalThis.C_ = (_context, s) => s;

const stubs = {
    'gi://Clutter': 'export default {KEY_Escape: 0xff1b};',
    'gi://GLib': `export default {USEC_PER_SEC: 1000000,
        get_monotonic_time: () => world.now, getenv: n => world.env[n] ?? null,
        Variant: class { constructor(t, v) { this.t = t; this.v = v; } }};`,
    'gi://Gio': `export default {DBusCallFlags: {NONE: 0},
        Settings: class extends world.Emitter {
            constructor(p) { super(); this.id = p.schema_id; world.settings = this; }
            get_boolean(k) { return this.id + '/' + k === 'org.gnome.desktop.lockdown/disable-log-out' && world.locked; }
        },
        DBus: {session: {call(...a) {
            world.calls.push([a[0], a[1], a[2], a[3], a[4].t, ...a[4].v].join(' '));
            world.answer = a[9];
        }}}};`,
    'resource:///org/gnome/shell/extensions/extension.js': `
        export class Extension {}
        export class InjectionManager {
            saved = [];
            overrideMethod(o, n, f) { const was = o[n]; this.saved.push([o, n, was]); o[n] = f(was); }
            clear() { for (const [o, n, was] of this.saved.reverse()) o[n] = was; this.saved = []; }
        }`,
    'resource:///org/gnome/shell/ui/dialog.js':
        'export class MessageDialogContent { constructor(p) { Object.assign(this, p); } }',
    'resource:///org/gnome/shell/ui/main.js': `
        export const panel = {statusArea: {screenSharing: world.button}};
        export const endSessionDialog = world.endSessionDialog;
        export const notifyError = (...a) => world.errors.push(a.join(': '));`,
    'resource:///org/gnome/shell/ui/modalDialog.js': 'export const ModalDialog = world.ModalDialog;',
};

// The stand-ins take the place of the imports; nothing else in the file changes.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logout-button-'));
process.on('exit', () => fs.rmSync(dir, {recursive: true, force: true}));
let text = fs.readFileSync(source, 'utf8');
Object.entries(stubs).forEach(([name, body], i) => {
    fs.writeFileSync(path.join(dir, `${i}.mjs`), body);
    text = text.replaceAll(`'${name}'`, `'./${i}.mjs'`);
});
fs.writeFileSync(path.join(dir, 'extension.mjs'), text);
const {default: LogoutButton} = await import(pathToFileURL(path.join(dir, 'extension.mjs')));

const {button} = world;
const extension = new LogoutButton();
const counts = () => `questions ${world.questions.length}, logouts ${world.calls.length}, stopped ${world.stopped.length}`;
const start = () => { button.share('remote desktop'); button.share('screen cast'); extension.enable(); };

const scenarios = {
    look() { start(); return button.look; },
    cancel() { start(); button.click(); const q = counts(); world.questions[0].press('Cancel'); return `${q}; ${counts()}`; },
    // Escape and Return both cancel: the one key named, and the button in focus.
    keys() {
        start(); button.click();
        return world.questions[0].buttons.map(b => `${b.label} ${b.key ?? '-'} ${b.default ?? '-'}`).join(', ');
    },
    yes() { start(); button.click(); world.questions[0].press('Log Out'); return `${counts()}: ${world.calls[0]}`; },
    words() { start(); button.click(); return world.questions[0].text; },
    visitor() { world.env.HDW4S_LOGOUT_DESTROYS = '1'; start(); button.click(); return world.questions[0].text; },
    // The stream restarts, a second page takes over, the shell stops.
    closed() {
        start(); button.closed('remote desktop'); button.closed('screen cast');
        button.share('remote desktop'); button.share('screen cast');
        return `${counts()}; ${button.look}`;
    },
    twice() { start(); button.click(); button.click(); return counts(); },
    // Yes; a click while the desktop is leaving; GNOME's question cancelled; a click.
    again() {
        start(); button.click(); world.questions[0].press('Log Out'); button.click();
        const leaving = counts();
        world.endSessionDialog.emit('closed'); button.click();
        return `${leaving}; ${counts()}`;
    },
    nothing_came_of_it() {
        start(); button.click(); world.questions[0].press('Log Out');
        world.now += 16e6; button.click(); return counts();
    },
    refused() {
        start(); button.click(); world.questions[0].press('Log Out');
        world.answer({call_finish() { throw new Error('locked down'); }}, null); button.click();
        return `${world.errors.join()}; ${counts()}`;
    },
    third() {
        start(); button.share('somebody else'); const look = button.look; button.click();
        return `${look}; ${counts()}; ${button.look}`;
    },
    lockdown() {
        start(); world.locked = true; world.settings.emit('changed::disable-log-out');
        const look = button.look; button.click(); return `${look}; ${counts()}`;
    },
    disable() {
        start(); button.click(); extension.disable(); const q = counts(); button.click();
        const left = world.endSessionDialog.handlers.length + world.settings.handlers.length;
        return `${button.look}; ${q}; ${counts()}; handlers ${left}`;
    },
    enabled_again() { start(); extension.disable(); extension.enable(); button.click(); return `${button.look}; ${counts()}`; },
    // Another GNOME, another button: refuse, and leave it alone.
    changed() {
        button.icons[1].icon_name = 'something-else'; const before = button.look;
        let said = 'loaded';
        try { start(); } catch (e) { said = 'refused'; }
        button.click();
        return `${said}, ${button.look === before ? 'unchanged' : 'changed'}; ${counts()}`;
    },
};
console.log(scenarios[scenario]());
