# hdw4s

**hdw4s** gives an existing account on an existing machine a full GNOME desktop
that is reachable from a web browser.

It is not a container image. Containers suit a disposable desktop, but they do
not fit when the desktop you want belongs to a machine and an account that
already exist, with that machine's files, that account's home directory, and
the software already installed there. hdw4s streams that desktop instead of
building a new one.

The streaming itself is done by
[Selkies](https://github.com/selkies-project/selkies), which is not this
project's work. hdw4s is the part that makes it something you can install:
session lifecycle, display and port allocation, a firewall table, and a way to
share a home directory with another desktop without the two corrupting each
other's settings.

## Core concepts

### 1. One session, one systemd unit

A session is `hdw4s@<user>.service`. It runs, as that user, a GNOME session and
the streaming server: GNOME 46 on an X server with the `dummy` driver, GNOME 50 on
Wayland without a monitor. No graphics card is needed and no virtual terminal is
claimed, which is what lets an ordinary account start a desktop from a service that
has no seat and no login.

Systemd owns the cleanup. The runtime directory and the session's private `/tmp`
go away when the unit stops, however it stops, so there are no stale locks or
sockets to sweep up afterwards.

### 2. Ports are allocated; displays are not

Each session gets a slot, recorded once and never moved, that fixes its TCP
port. A reverse proxy and a firewall can both be configured against that and
stay valid as accounts come and go.

Where a session has an X server, the display number is left to it: it claims the first
free one without a race and reports back when it is ready to serve. Nothing outside the
machine ever sees it, so it does not need to be predictable.

### 3. A shared home directory does not have to mean a shared desktop

A GNOME session assumes it owns its home directory. When the same home is
mounted on several machines and a desktop runs against it on each, those
sessions end up writing the same settings database, keyring and metadata
stores. None of these are safe to share, and several use memory-mapped or
journalled files that do not work over NFS at all.

`HDW4S_ISOLATION=profile` keeps the shared home for the user's *files* and moves
most of the session's settings, state and cache to local disk -- most, because
the streaming server writes two dotfiles that no XDG variable reaches; see
`hdw4s(8)`, SHARED HOME DIRECTORIES, and `HDW4S_DPI`. Documents, Desktop and
Downloads still point at the real shared directories. Desktop appearance, saved
passwords and the browser profile become per-session.

This cannot be tuned component by component: those components conflict because
they are shared, so the fix is to stop sharing them.

## Features

* **Works with the accounts you have.** No new users, no container images, no
  separate home directory. Point it at a username and that user gets a desktop.
* **No second login.** There is no login screen and no connect dialog: the
  proxy in front has already identified the user. The desktop follows the
  browser window, sound plays in the browser, and the microphone and camera
  can be used from inside the desktop. Files can be uploaded and downloaded;
  they go to and from the account's Downloads folder.
* **Ordinary reverse proxying.** One TCP port per session, carrying plain HTTP
  and a WebSocket. There is no second channel to route, and in the default
  configuration nothing has to open a UDP path to the host, so the proxy can
  live on another machine and needs to understand nothing beyond HTTP. (A
  browser that reaches a session with no proxy in between does need one; that
  is what `HDW4S_MEDIA_PORTS=direct` is for.)
* **One browser at a time.** Open the same desktop somewhere else and the new
  window takes it over. The old one stops, says the desktop was opened
  somewhere else, and offers to bring it back. Nothing in the desktop is lost
  either way. A desktop can also be shown across two browser windows as two
  monitors.
* **A pool of throwaway desktops**, if you want one. Visitors arrive at a
  single hostname and each gets a fresh desktop that nobody had to set up; a
  returning visitor gets their own back, and it is discarded when it ends. See
  `hdw4s(8)`, THE EPHEMERAL POOL.
* **An optional shared folder.** With `HDW4S_SHARED` set, every desktop on the
  machine sees `/shared`, for handing files from one to another. Off unless
  you turn it on; see `hdw4s(8)`, THE SHARED DROP AREA.
* **Coexists with desktops on other machines** that share the same home
  directory over the network.
* **Firewalled by construction.** The package owns one nftables table covering
  the whole port block, written once, so a rule cannot fall behind which
  sessions happen to be running.
* **Updates Selkies carefully.** A daily timer keeps Selkies at the release this
  version of hdw4s was tested with. It verifies the download against a
  recorded hash before replacing anything, checks that the new server works,
  rolls back if it does not, and restarts only desktops nobody is using. When
  upstream publishes something newer, it says so instead of installing it.
  GNOME 50 gets the upstream pre-release this version of hdw4s was tested with,
  pinned the same way.

## Installation

Several dependencies (`gnome-session`, `passt`, `python3-xlib`, `xdotool` and
the `libva` libraries) are in Ubuntu's **universe** component, so enable it
first:

```bash
sudo add-apt-repository universe
```

Then download both packages from the
[latest release](https://github.com/gutschke/hdw4s/releases/latest) and install
them together:

```bash
sudo apt install ./hdw4s_*_all.deb ./hdw4s-shared-sweep_*_all.deb
```

The package then downloads, verifies and installs Selkies in the background;
there is nothing to install separately. `journalctl -fu hdw4s-updater.service`
shows its progress.

Alternatively, install from a checkout:

```bash
git clone https://github.com/gutschke/hdw4s
cd hdw4s
sudo ./install.sh
```

Before installing an older checkout over a newer one, run
`sudo /usr/local/lib/hdw4s/hdw4s-relay-dropin downgrade`.

Keep universe enabled afterwards. The streaming server uses `xdotool` for
keystrokes that some applications accept no other way, and if it disappears the
keyboard partly stops working while everything else looks fine.

## Configuration

Before starting anything, say which reverse proxy is allowed to reach these
desktops:

```bash
sudo hdw4s set HDW4S_PROXIES='192.0.2.10 2001:db8::10'
sudo hdw4s firewall --apply
```

Settings can be changed from the command line or by editing
`/etc/hdw4s/hdw4s.conf` directly; `hdw4s set` edits the file in place and
leaves comments, ordering and anything you wrote by hand where they were.

Then give an account a desktop and see what it was assigned:

```bash
sudo hdw4s enable alice
sudo hdw4s list
```

```
INSTANCE           USER       PORT   AUTH  PROFILE  TRANSPORT  STATE     CLIENTS DISPLAY
alice              alice      7300   yes   no       tcp        inactive  -       -
```

`inactive` is the normal state: nothing runs until the first connection, and
the display is assigned when it does. `CLIENTS` is how many browsers are
connected; check it before connecting to somebody else's desktop, because
connecting takes it from them. `PROFILE` is `no` until isolation is
turned on, below.

Point the proxy at that port. To share a home directory with another desktop,
turn isolation on for that session:

```bash
sudo hdw4s set alice HDW4S_ISOLATION=profile
```

That session then has its own keyring rather than sharing the account's. Give
it one that unlocks without a prompt:

```bash
sudo hdw4s keyring alice
sudo systemctl restart hdw4s@alice
```

## How the proxy reaches a session

Three transports, in decreasing order of how much the machine can guarantee:

```bash
sudo hdw4s transport alice unix    # a socket; permissions decide who connects
sudo hdw4s auth alice              # a secret only the proxy knows
```

A **Unix socket** is the strongest, and the right choice whenever the proxy can
see the same filesystem: there is no address to spoof and no secret to leak,
only a file the proxy's group can open and nothing else can. It does not cross
a machine boundary.

For a proxy **on another machine**, `hdw4s auth` adds a credential the proxy
injects on every request, so defeating the firewall's address list is no longer
enough on its own. The user never sees it and there is still no login screen.

`hdw4s proxy alice` prints an nginx configuration matching whichever of these
the session is set up for, including the WebSocket and timeout settings a
desktop needs.

If the proxy adds a `Content-Security-Policy`, its `script-src` must allow
`data:` and `blob:`. Without `data:` the desktop works but has no sound in
either direction.

## Security

**A session performs no authentication of its own.** That is deliberate: it
exists to sit behind a proxy that has already identified the user, so that
reaching the desktop takes no second login. It also means anything that can open
a connection to a session port gets an interactive desktop as that account: it
can type, click, read and write the clipboard, move files in and out of the
Downloads folder, resize the screen, and take the desktop away from whoever is
using it.

**A desktop whose account can `sudo` is a desktop whose compromise is root.**
`sudo` inside a session works exactly as it does anywhere else: `sudoers` and
PAM decide, a password is asked for, a wrong one is refused. This package adds
no rule and no exception, and does not restrict `sudo` either; `hdw4s(8)`,
RUNNING SOMETHING AS ROOT, explains. If an account should not administer the
machine from a browser, say so in `sudoers`.

Two endpoints, `/api/status` and `/api/health`, answer before any authentication
runs. A proxy credential hides who is connected, not that a session exists.

The streaming server can do more than show a desktop. hdw4s sets each of those
features on the server's command line, by name, instead of relying on
upstream's defaults, and locks them so that a browser cannot change them: file
transfers are on and limited to the Downloads folder; gamepads, extra players,
the server's command and metrics endpoints and its agent interface are off.
This has to happen at the server, because those features share a URL prefix
with the stream and a proxy cannot tell them apart. If you change any of them,
the paragraph above no longer describes what a session exposes.

So `HDW4S_PROXIES` is not a convenience setting. It is the only thing between a
session and everything that can route to the machine. Terminate TLS at the
proxy, authenticate there, and do not expose a session port by any other route.

The package's firewall table can reliably *close* the port block but cannot
guarantee it is *open*: an nftables drop overrides another table's accept, but
not the reverse. If something else filters this machine, the proxy may also
need a rule there.

Run `hdw4s firewall --check` to confirm every session is actually covered. A
timer runs the same check periodically and puts the table back if something
else flushed the ruleset -- `ufw reload` and `netfilter-persistent` both do,
and without the check every session would go on serving, unfiltered, with no
warning.

## Requirements

Ubuntu 24.04 or 26.04, or a Debian of comparable vintage, and GNOME. No graphics
card is needed.

**A machine with no screen.** hdw4s is for headless machines. Running a session
for an account that is also logged in at a physical console on the same
machine is not supported and not tested. Nothing forbids it, and there is no
known reason it could not work -- `HDW4S_ISOLATION=profile` exists for the
conflict it would cause -- but nothing checks for it or warns about it, and two
desktops sharing one account's settings corrupt them without complaint.

**An account gets one desktop.** Asking for a second on the same machine is
refused; sessions on *different* machines sharing one home directory are a
supported case and are unaffected.

**GNOME 46 or GNOME 50.** These are what the two Ubuntu releases ship, and the only
versions tested. One package serves both and goes by the GNOME it finds, also after
a release upgrade. GNOME 50 has no X11 session and needs a systemd user manager, so
there each desktop runs on Wayland with a manager of its own, inside its unit, where
stopping the unit still ends everything. `hdw4s check` says if that is not in place.

On Ubuntu 26.04 the AppArmor profile that comes with `passt` can leave desktops without a
network. `hdw4s check` warns of it, and hdw4s(8), **NETWORK**, has the two commands that
set it aside.

Another desktop, such as `HDW4S_SESSION=startxfce4`, runs on X11 with either. Next to
GNOME 50 it needs `xserver-xorg-core` and `xserver-xorg-video-dummy`.

**Linux on ChromeOS.** Its kernel lacks the nft matches the machine-side half of
a desktop's network fence is built from, so it is built from `iptables` marks
instead, if that package is installed; without it no desktop starts.
`hdw4s check` says which is in force. Only named desktops start this way until
you allow visitors' too, which suits a Chromebook that one person uses:
`hdw4s set HDW4S_EPHEMERAL_ON_IPTABLES=yes`. What it gives up is in hdw4s(8),
**NETWORK**.

## Testing

Ubuntu 24.04 and 26.04 are what this is developed and tested on.
`.github/clean-install-test.sh` installs the built package onto a freshly
bootstrapped 24.04 system and checks that the streaming server ends up
installed and loadable. A Debian of similar vintage is expected to work but may
need a dependency the package does not name, so treat a first install there as
something to watch; the test takes `--suite` to try another release.

Two further suites run against a session that is actually up.
`.github/live/lockdown.py` asks the running server for its settings and checks
that every feature this package pins is set the way it should be, and set by
the operator rather than left to an upstream default.
`.github/live/walkthrough.py` drives two headless browsers through what a user
does: is there a picture, is there sound, does the desktop follow the window,
and does a second window take the session over cleanly and give it back. Both
need nothing but python3.

## Documentation

`man hdw4s`, mirrored as [hdw4s.8.md](hdw4s.8.md).

## Uninstalling

```bash
sudo apt remove hdw4s hdw4s-shared-sweep    # or, from a checkout install:
sudo /usr/local/lib/hdw4s/uninstall.sh
```

Session profiles under `/var/lib/hdw4s` are left behind on purpose. Remove them
by hand if those desktops are not wanted again.
