hdw4s(8) -- headless GNOME desktop streamed to a web browser
============================================================

## SYNOPSIS

`hdw4s` `list` [`--seats`]<br>
`hdw4s` `check`<br>
`hdw4s` `show` <instance><br>
`hdw4s` `exec` [`-X`] <desktop> [`--`] <command> [<argument>...]<br>
`hdw4s` `enable` <instance><br>
`hdw4s` `disable` <instance><br>
`hdw4s` `release` [`--internal`] <instance><br>
`hdw4s` `transport` <instance> `tcp`|`unix`<br>
`hdw4s` `auth` <instance><br>
`hdw4s` `noauth` <instance><br>
`hdw4s` `proxy` <instance><br>
`hdw4s` `icons` [`--sheet` <file> [<letters>]]<br>
`hdw4s` `icons` `--pick` <instance>|`--pool` [<desktop>]<br>
`hdw4s` `set` [<instance>] <KEY>=<VALUE>...<br>
`hdw4s` `unset` [<instance>] <KEY><br>
`hdw4s` `seed` <instance> [`--only` <path>]...<br>
`hdw4s` `keyring` <instance><br>
`hdw4s` `reap`<br>
`hdw4s` `pool` `size` [<N>]|`show`|`set` <KEY>=<VALUE>...|`unset` <KEY>|`proxy`<br>
`hdw4s` `template` `edit` [`--yes`]|`keep` [<path>...]|`forget` <path>...|`reset`|`show`<br>
`hdw4s` `firewall` `--apply`|`--check`|`--print`|`--restore`<br>
`hdw4s` `--version`

## DESCRIPTION

**hdw4s** gives an existing account on an existing machine a full GNOME desktop
that is reachable from a web browser. It needs no graphics card and no
container: the point is to reach the machine and the account that are already
there.

Each session is a systemd unit that runs, as that user, a GNOME session and the
Selkies streaming server. GNOME 46 runs on an X server with the `dummy` driver,
GNOME 50 on Wayland without a monitor. Neither touches a virtual terminal or an
input device, which is what lets an ordinary account start one from a service with
no seat and no login.

Sessions are expected to sit behind a reverse proxy that terminates TLS and
identifies the user. The streaming server itself runs with authentication
switched off, so that a user who is already known to the proxy lands on their
desktop without a second login. See **REVERSE PROXY AND SECURITY**.

## COMMANDS

  * `list` [`--seats`]:
    Print every person's desktop with its user, port, whether it has a
    credential of its own, whether it keeps its settings apart from the home
    directory, its transport, its unit state, how many browser connections it
    has and its current display. The
    ephemeral pool is one line under the table: how many seats it has and how
    many are in use, with a warning once 80% of them are, while there is still
    time to add seats before a visitor is turned away.

    CLIENTS answers "would connecting now take this desktop from somebody?",
    which STATE does not: a running desktop is often one nobody is looking at.
    It counts browser connections, not people -- a second screen is a
    connection of its own -- at the moment of asking. `-` is no desktop
    running; `?` is a count that could not be read, never to be taken as 0.

    With `--seats`, list the pool's seats and the template-authoring slot
    instead: each one's unit state, its display, and what is holding it --
    for finding out what is wrong with the pool, not for configuring it.
    LETTING is the first 8 characters of the token in the address of the
    visitor whose desktop the seat is running now, `/s/<token>/`: what a
    visitor can read out of their browser, and what `exec` accepts. `-` is no
    visitor's desktop; `?` is a lookup that failed; it takes root to see.

  * `check`:
    Report any running session that is not publishing the identity a returning
    browser tab compares itself against, whether the machine can hand anybody a
    desktop at all, whether its GNOME is one that can start here, whether a
    running GNOME 50 desktop holds a display or sound server the machine set for
    another session (see `HDW4S_KEEP_ENVIRONMENT`), and whether the
    memory limit on the desktop slice is a number this machine can actually
    reach -- and, with `/shared` on, whether desktops
    are being given a table and anybody is sweeping it. Exit non-zero if any of
    those is wrong.
    Nothing is restarted: the point is that somebody is told which session and
    why. See DIAGNOSTICS.

  * `show` <instance>:
    Print one session's settings and, for each of them, which file it came from.

  * `exec` [`-X`] <desktop> [`--`] <command> [<argument>...]:
    Run one command inside a running desktop, as that desktop's user, with its
    files, its session bus and its settings -- for asking a desktop what it
    sees, which a command run beside it cannot do: a visitor's home and `/tmp`
    exist only inside their desktop, and the same paths outside are empty.
    Root only. <desktop> is a person's instance name as in `list`, a pool seat
    as in `list --seats`, or a visitor's desktop by the address in their
    browser, `/s/<token>/`, or the token's first 8 characters or more.

    An address is accepted only while the visit it belongs to holds the seat's
    current desktop. Seats are given to the next visitor once one leaves, so
    the address of a visit that has ended is refused with the reason, rather
    than run in whoever has the seat now.

    The command joins the desktop's namespaces, control group and user (uid,
    group and supplementary groups), takes its umask and resource limits, and
    is given the desktop's environment
    only for the variables in `/usr/lib/hdw4s/hdw4s-session-environment`,
    which never includes the session's credential. It dies with the desktop
    and counts against its memory limit. Before it runs, `exec` reports on
    standard error what is the same as the desktop and what is not. The
    desktop's seccomp filter cannot be copied, so a system call the desktop is
    refused may succeed here, and it says so every time.

    It never starts a desktop, never connects to its stream, and does not hand
    the command `DISPLAY`, `XAUTHORITY` or `ICEAUTHORITY` unless asked to with
    `-X`. Without `-X` that is a courtesy, not a boundary: anything running as
    the desktop's user can find its screen, and so can read its clipboard or
    type into it. With `-X` the command's windows open on that desktop's
    screen -- a terminal or a settings tool put into a damaged desktop to
    repair it rather than discard it -- and whoever is using the desktop sees
    them and can type into them. Its sound needs no option: the desktop's
    sound server is handed over either way. Do not run
    commands in a desktop somebody is using without telling them. The command
    runs in a session of its own and never holds your terminal: when your input
    and output are both a terminal it gets a fresh one and your keyboard, as
    with `ssh -t`; otherwise its output comes through pipes, and its input is
    yours only if that is not a terminal (else it reads end-of-file), so a
    pager after a `|` keeps your keys. The exit
    status is the command's; 125 means `exec` refused, and says why.

  * `enable` <instance>:
    Allocate a slot for a session and open its front door. The desktop is not
    started here and is not started at boot: the socket listens, and the first
    connection to arrive starts the session behind it. Safe to re-run.
    Refused for a seat of the ephemeral pool and for the template-authoring
    slot: neither is a person's desktop, and the refusal says what to run
    instead.

  * `disable` <instance>:
    Stop a session and close its front door, so nothing starts it again. The
    slot stays reserved, so the port does not change if it is enabled later.
    Refused for a seat of the ephemeral pool, where it would make the pool
    smaller with nothing reporting it, and for the template-authoring slot.

  * `noauth` <instance>:
    Remove the credential `auth` added, and explain when running without one is
    a reasonable choice. Editing the file by hand is the same decision made
    quietly; this is the supported way to make it.

  * `reap` :
    Stop sessions nobody has connected to for `HDW4S_IDLE_DAYS`. Run from a
    timer; there is no need to invoke it by hand. Stopping a named session
    keeps its files and settings; stopping an ephemeral slot destroys the
    session, because its home and profile are held in memory.

  * `release` [`--internal`] <instance>:
    Stop a session and give up its slot, so another session may take the port.
    The session's profile directory is left in place.

    A seat of the ephemeral pool is never released by name: `pool size`
    chooses which seats go. The template-authoring slot is released only with
    `--internal`, which is refused for anything else. Releasing it is never
    needed -- `template reset` empties the template -- but is harmless: the
    next `template edit` sets up a fresh one.

  * `transport` <instance> `tcp`|`unix`:
    Choose how the reverse proxy reaches this session. See **TRANSPORTS**.
    An ephemeral slot is not offered the choice: it is always reached over its
    Unix socket, and `tcp` is refused for one.

  * `auth` <instance>:
    Require the proxy to present a secret as well as an acceptable address.
    Generated here, sealed to this machine, and never shown to the user, so
    there is still no login screen.

    Refused for an ephemeral slot, where a credential excludes
    nobody: the socket is group-owned by the reverse proxy and open to nothing
    else, so the only caller that can reach it is the one that would be given
    the secret. What it would do instead is answer that proxy with 401 until the
    proxy is configured with it, so one session refuses connections its
    neighbours accept for a reason no listing explains.

  * `proxy` <instance>:
    Print an nginx configuration for this session, matching whichever
    transport and authentication it is set up for. Refused for a seat of the
    ephemeral pool and for the template-authoring slot, which are reached
    through the pool's one hostname: `pool proxy` prints that.

    The block answers `/manifest.json` with the manifest hdw4s writes for the
    desktop, which carries the name and icon of **THE INSTALLED APP**. Keep that
    `location`: without it the tab and an installed app are named "Desktop".
    Where nginx runs on the same machine it reads the file on every request,
    so a later change needs no edit. A proxy on another machine takes the
    commented `return` line instead, a copy that is printed again after each
    change. Blocks printed before 2.9 answer with a fixed copy; replace that
    `location` with the new one.

  * `icons` [`--sheet` <file> [<letters>]]:
    List the designs and colours `HDW4S_APP_ICON` and `HDW4S_APP_COLOR` take.
    With `--sheet`, draw every design into a PNG, with <letters> (default `Ab`)
    in it, to choose from.

  * `icons --pick` <instance>|`--pool` [<desktop>]:
    Choose them in a window: every design in the chosen colours and letters,
    and the choice at the sizes a tab and a shelf show it, on light and dark.
    The window opens on <desktop>'s screen, by default the one being
    configured; it must be the administrator's own, and never a visitor's,
    because whoever is at that screen sees it. It runs as that desktop's user
    and writes nothing: its choice comes back to the terminal, which shows
    what would change and applies it after a yes, as `set` would. Needs GTK 4
    (`gir1.2-gtk-4.0`).

  * `pool size` [<N>]:
    With no number, print how many seats the ephemeral pool has, which of them
    are in use and why, and anything about the pool that does not agree with
    `HDW4S_EPHEMERAL_SLOTS`. With a number, make the pool that size **now**,
    with no reboot: new seats are set up and offered to visitors at once, and
    seats are taken away from the highest-numbered down. Either way, where the
    desktops' network fence is built from `iptables` marks, it says whether
    the seats will start there (`HDW4S_EPHEMERAL_ON_IPTABLES`). See **THE
    EPHEMERAL POOL**.

    A seat a visitor is using is never taken away, whether or not anybody is
    looking at it at the moment. The pool then stops one above it, the command
    says which seat held it there and how to end that desktop, and it exits
    non-zero. Running it again later with the same number finishes the job, and
    so does running it again after it was interrupted.

  * `pool show`:
    What `pool size` prints, then every setting an ephemeral desktop starts
    with, its value, and the file it came from.

  * `pool set` <KEY>=<VALUE>...:
    Change a setting for every ephemeral desktop, and for the
    template-authoring desktop, so that a template is made on the desktop
    visitors get. Written to `/etc/hdw4s/_hdw4s_pool.conf`, which those
    desktops read after `hdw4s.conf` and which wins over it; named desktops do
    not read it. It applies to each desktop that starts afterwards: one a
    visitor has open keeps what it started with until it ends, and nothing
    tells you to restart it.

    The settings read once for the whole machine rather than by each desktop
    -- the `HDW4S_EPHEMERAL_*` sizes, background and URL -- are written to
    `hdw4s.conf`, where they are read, and the command says when they apply.
    Refused: settings a pool desktop has a fixed answer to (`HDW4S_ISOLATION`,
    `HDW4S_PROFILE_DIR`, `HDW4S_TRANSPORT`, `HDW4S_AUTH`,
    `HDW4S_PROXY_GROUP`), settings that apply to the whole machine (use `set`),
    `HDW4S_EPHEMERAL_SLOTS` (use `pool size`), and an `HDW4S_IDLE_DAYS` of `0`, which
    would never free a seat.

  * `pool unset` <KEY>:
    Comment a pool setting out, so the machine's value applies to the pool
    again -- or, for a setting the package gives the pool a default of its own
    (`HDW4S_MEDIA_ARTWORK`), that default. Refused for `HDW4S_IDLE_DAYS` while the machine's value is `0`,
    since the pool would then never be reaped.

  * `pool proxy`:
    Print the nginx configuration for the pool: one hostname, pointed at the
    pool's front door. See **THE EPHEMERAL POOL**.

  * `set` [<instance>] <KEY>=<VALUE>...:
    Change a setting without opening an editor. With an instance, writes to
    that session's file; without one, to the defaults. The edit is deliberately
    conservative: an existing assignment is changed where it stands, keeping
    its indentation and any note written after it on the same line; otherwise
    the documented default is uncommented in place, so the explanation above it
    still applies; otherwise the setting is appended. Nothing else in the file
    is touched, and anything not offered here can still be edited by hand.
    `HDW4S_EPHEMERAL_SLOTS` is refused, here and by `unset`: it is written by
    `pool size`, which changes the seats along with it. A seat of the ephemeral
    pool and the template-authoring slot are refused as an instance, here and
    by `unset`: a visitor is handed whichever seat is free, so the pool's
    desktops are configured together, with `pool set`.

  * `unset` [<instance>] <KEY>:
    Comment a setting out so the default applies again. The line is commented
    rather than deleted, so the value that was there stays visible.

  * `seed` <instance> [`--only` <path>]...:
    Copy an account's existing desktop settings from its home directory into an
    isolated session's profile, once: `~/.config` and `~/.local/state`. Not
    `~/.local/share`, which an isolated session reads in the home itself. Only ever in that direction, only when
    asked, and only into a profile that is still empty -- a profile with
    anything in it is one somebody has used, and there is no way to tell which
    of two copies of a setting is the newer. Re-running is refused rather than
    overwriting; remove the profile first if starting over is really meant.

    This is a snapshot and not a link. The two diverge from that moment on.

    `--only` limits the copy to the named paths, relative to the home
    directory, and may be given more than once. An account that has been in
    use for years accumulates settings for programs that will never run in
    this session; copying all of it forward only carries the accumulation
    into a second place. Naming what matters -- the settings database, the
    browser profile, the handful of applications actually used -- is usually
    a great deal less than what is there. Paths that do not exist are
    reported and skipped, and the exclusions above still apply inside the
    paths that do.

        hdw4s seed alice --only .config/dconf --only .config/google-chrome

    Caches are skipped, including the ones browsers keep inside their profile
    directories rather than under `~/.cache`; they are regenerable and are
    usually almost all of the size. So are downloaded models and component
    data: a current Chrome fetches an on-device language model of nearly three
    gigabytes, per profile, which dwarfs everything worth carrying across. Saved passwords are skipped too, since the
    session has its own keyring with its own password.

    The session must be stopped, or the copy captures half-written state.

  * `keyring` <instance>:
    Give a session its own keyring with a generated password, sealed to this
    machine with systemd-creds and handed to the session at start time, so it
    is unlocked without anyone typing anything. The session's keyring is
    separate from the account's login keyring: passwords saved in one are not
    visible in the other. Requires root and a restart of the session.

  * `template edit` [`--yes`]:
    Change what every new ephemeral desktop starts from. Starts the
    template-authoring desktop -- setting it up the first time, so there is
    nothing to do beforehand -- and prints a link that works **once, within five
    minutes**. Open it, change what you like, and **log out** of that desktop
    when done: the command then asks whether to publish the changes.
    Interrupting the command stops the desktop and keeps nothing. It is for
    editing, not for working in: nothing but this command starts that desktop,
    and one left running by a command that was killed is stopped, unpublished,
    by the next `template edit`.

    What is published is an allow-list, so a setting nobody thought of is left
    out rather than handed to every visitor. Carried: GNOME settings,
    including everything GNOME Tweaks sets (the background, the dock, focus
    mode, desktop icons, fonts, window buttons, extensions' settings; not
    notifications, recent folders, command histories, or weather and
    world-clock locations), pictures added as backgrounds, startup
    applications, default applications, GNOME Shell extensions, fonts, icons
    and themes installed for the user, and Chrome's extensions, bookmarks and
    preferences. **Not carried**: Chrome's cookies, history, saved logins,
    autofill, open tabs, site storage, or any extension's own stored data --
    extensions arrive installed, with their defaults. Signing in to a Google
    account in the authoring desktop is refused by the managed Chrome policy;
    visitors' own desktops allow it. Nothing else from the home directory is
    carried unless `template keep` names it. A setting that names a file only
    the authoring desktop had is left out and reported, and the publish lists
    every command the template makes a visitor's desktop run.

    Set `HDW4S_EPHEMERAL_URL` to have the full link printed. Running desktops
    keep what they started with.

  * `template keep` [<path>...]:
    Also carry a program's own settings, which the built-in list leaves out --
    say the preconfigured printers of a slicer, or an IDE's board URLs. Name
    the path as it is in a home directory:

        hdw4s template keep ~/.config/PrusaSlicer ~/.config/OpenSCAD
        hdw4s template keep ~/.arduinoIDE

    Where a program following XDG actually keeps it inside the desktop is
    worked out for you. The next published `template edit` carries it whole,
    minus anything in it named like browser storage, a history or a
    credential, and it reports, by name only, files that look as though they
    hold a password or token, and anything large: every new desktop copies
    the template into memory as it starts, so install big content (board
    cores, libraries) system-wide rather than keeping it. Refused outright:
    Chrome's profile, keys and keyrings, caches, and anything as broad as
    `~/.config`. The program itself must be installed on the machine. With no
    path, lists what is kept.

  * `template forget` <path>...:
    Stop carrying a kept path, from the next publish on.

  * `template reset`:
    Remove the template: new ephemeral desktops start from the stock desktop.
    The way back when a published template has broken something.

  * `template show`:
    List the settings and files the template carries.

  * `template copyfrom` [<user>`@`]<host> | <file>:
    Publish another hdw4s machine's template here, as an edit here would be,
    including this machine's settings database. Given a host, one `rsync`
    pulls what that machine has published; the command is printed before it
    runs, so a failure can be retried or debugged by hand, and reaching the
    other machine as root is left to the administrator. Given a file, it is an
    archive `template export` wrote: the route for machines that cannot reach
    each other. The archive is unpacked refusing absolute paths, `..`, device
    files and links that lead outside it.

  * `template export` <file>:
    Write the template published here to one archive, for `template copyfrom`
    on another machine. An existing file is never overwritten.

  * `lan list` [<instance>]:
    What each named desktop has been granted on the LAN, beyond the public
    internet and the machine's essentials. See **NETWORK**.

  * `lan grant` <instance> <host>[:<port>[/tcp|/udp]]...:
    Let the named desktop <instance> reach a host on the LAN: every port, or
    one port (TCP and UDP unless one is named). <host> is an address or a name,
    which is resolved again whenever the rules are rebuilt. The grant applies to
    a running desktop at once, survives restarts and reboots, and lasts until
    revoked. Root only. Refused for an ephemeral or authoring slot and for any
    account whose uid lies in the slot uid window: those uids are reused by the
    next visitor. It prints what a firewall between this machine and the host
    must also allow, and changes nothing outside this machine.

  * `lan revoke` <instance> <host>[:<port>]... | `--all`:
    Take a grant away. Connections already open through it end at once.

  * `lan reload` [<instance>...]:
    Re-apply `HDW4S_NET_ALLOW`, `HDW4S_NET_LAN` and the grants to running
    desktops without restarting them; without an instance, to every one.

  * `firewall --apply`:
    Rewrite the package's nftables table and the kernel's reserved-port list
    from the current configuration. Run this after changing `HDW4S_PROXIES`,
    `HDW4S_BASE_PORT` or `HDW4S_BLOCK_SIZE`. `systemctl reload hdw4s-firewall`
    does the same. A manual stop or restart of that unit is refused: every
    desktop requires it, and systemd would restart them all with it.

  * `firewall --check`:
    Report whether the table is loaded and whether every session listens on a
    port the table actually covers. Exits non-zero if not.

  * `firewall --restore`:
    Put the table back if it has gone missing, and do nothing if it has not.
    Run periodically by `hdw4s-firewall.timer`; see **REVERSE PROXY AND
    SECURITY**.

  * `firewall --print`:
    Write the ruleset to standard output without loading it.

## INSTANCES

An instance is a user name. An account has one desktop:

    hdw4s enable alice

An account wanting desktops on *several machines* at once is a different thing
and is supported; see `HDW4S_ISOLATION`.

**Logging out ends the desktop.** Logging out from the desktop's own menu stops
its session cleanly; nothing starts it again until somebody visits its address,
and that visit starts a fresh desktop with no login screen. A browser tab that was
left open does not count as a visit: it says that the desktop has ended and offers
a button that starts a fresh one. Nor does a script or a monitor, which is answered
with status 410. After a stop by an administrator, an open tab does start the
desktop again, and so it may after a logout where an administrator rewrote the
relay's `30-session.conf`: an upgrade that does not recognise its lines leaves it
as it is and names it. A desktop nobody is connected to costs nothing, so this is
also how to restart one from inside it.

**On a GNOME 50 desktop the orange button in the top bar logs out.** GNOME shows
it while the screen is shared, which here is always, and means it to stop the
sharing. So it says nothing about whether somebody is watching. Here a click asks first, for as long as it takes. If a program objects,
GNOME asks once more, and that question answers itself after 60 seconds. GNOME's
own stop button returns while something besides the stream shares the screen, and
where logging out is locked down. The button is a GNOME Shell extension,
`logout-button@hdw4s`, which belongs to root, uses no network and writes no
files. To keep GNOME's button, name it in GNOME's `disabled-extensions`; a person
can also switch it off in the Extensions app. The system menu always has
**Log Out**, unless GNOME's `always-show-log-out` is set to false. An
administrator sets either for everybody in a dconf database of the machine's
profile, or with `hdw4s template edit` for the pool; what a person chooses wins.

**A desktop that keeps failing is not started again.** Each run that ends in
failure -- not a logout, not a stop -- is recorded in
`/run/hdw4s/ledger/<instance>`. After three inside twenty minutes the next start
refuses before the desktop comes up, and a visitor gets a page naming the
desktop, when it last failed, when it will be tried again by itself, and the
commands below. `hdw4s check` reports it, and the journal says so once at
warning priority. Find the cause in `journalctl -u hdw4s@<instance>`, then:

    systemctl reset-failed hdw4s@<instance>.service
    rm -f /run/hdw4s/ledger/<instance>

The unit's own start limit stays behind this as a fuse, for a failure that
happens before the session's check can run; it is sized so that ordinary use,
logouts included, does not reach it, and it also lifts by itself, within an
hour. A visit to a desktop that is refusing starts no desktop and is not counted
as a failure, so it does not keep the refusal alive.

## CONFIGURATION

Two files are read in order, the second overriding the first:

    /etc/hdw4s/hdw4s.conf         defaults for every session
    /etc/hdw4s/<instance>.conf    settings for one session

`hdw4s show` <instance> prints the settings that apply to one session.

Most settings work per session for free, because a session reads the shared file
and then its own. Eight do not, and `hdw4s set` refuses to write them to a
session's file rather than accepting something that would have no effect:
`HDW4S_PROXIES`, `HDW4S_BASE_PORT`, `HDW4S_BLOCK_SIZE`, `HDW4S_MEDIA_PORTS` and
`HDW4S_BACKSTOP` are read when the firewall is applied, which happens once for the machine;
`HDW4S_EPHEMERAL_ON_IPTABLES` is read from this file alone, so that no other can
lower the fence around a visitor;
`HDW4S_ALLOW_SYSTEM_USER` is read before a session exists; and `SELKIES_VERSION`
belongs to the copy of the streaming server, of which there is one.

  * `HDW4S_PROXIES`:
    Addresses allowed to reach a session, separated by spaces; IPv4 and IPv6
    addresses and prefixes are both accepted. Empty means this machine only.

  * `HDW4S_ISOLATION`:
    `none` or `profile`. See **SHARED HOME DIRECTORIES**. Defaults to `none`.

  * `HDW4S_PROFILE_DIR`:
    Where an isolated session keeps its private profile. Defaults to
    `/var/lib/hdw4s`.

  * `HDW4S_BASE_PORT`, `HDW4S_BLOCK_SIZE`:
    The block of TCP ports sessions are allocated from. Defaults to 7300 and
    64. Two consecutive blocks are actually reserved: the first is what the
    reverse proxy connects to, and the second, immediately above it, is kept
    out of the kernel's ephemeral range and closed to connections from any
    desktop. Nothing listens in the second block: each session's streaming
    server listens on a filesystem socket instead (see FILES). So the defaults
    reserve 7300-7427, and only 7300-7363 are ever reachable from off the
    machine.

  * `HDW4S_ALLOW_SYSTEM_USER`:
    Set to `yes` to permit a session for an account below UID 1000.

  * `HDW4S_TRANSPORT`:
    `tcp` or `unix`. Set with `hdw4s transport`, which also arranges the units
    that go with it, rather than by hand. It applies to named desktops only:
    an ephemeral slot is always `unix`, whatever this says, because nothing
    outside the machine addresses one.

  * `HDW4S_PROXY_GROUP`:
    The group allowed to open a session's Unix socket, i.e. the group the
    reverse proxy runs as. Defaults to `www-data`.

  * `HDW4S_AUTH`:
    `none` or `basic`. **Per-session only**: this is state the tool writes into
    a session's own file, and putting it in the shared configuration does
    nothing. Turn it on with `hdw4s auth`, which also generates the secret, and
    off with `hdw4s noauth`.

    `hdw4s enable` turns it on for a session it creates, because the firewall
    filters what arrives from other machines and nothing stands between the
    session and the other accounts on this one: the streaming server listens on
    loopback, and any local account can open a loopback port. The reverse proxy
    presents the secret and the user never sees it, so there is no login
    screen either way. Re-running `hdw4s enable` on a session that already
    exists leaves the setting alone.

    There is deliberately no site-wide default. One existed and was removed: a
    shared switch for a security-relevant setting is chosen once, inherited by
    every session created afterwards, and invisible at the moment it takes
    effect -- so the session that ends up without a credential is not the one
    anybody decided about.

  * `HDW4S_SESSION`:
    The desktop to start; defaults to `gnome-session`. Anything that runs on
    X11 works too, and nothing else in a session depends on the choice. GNOME 50,
    which Ubuntu 26.04 ships, runs on Wayland; any other desktop needs
    `xserver-xorg-core` and `xserver-xorg-video-dummy` installed there.

  * `HDW4S_IDLE_DAYS`:
    How long a session may go with nobody connected before `reap` stops it.
    Defaults to 7. Measured by connections rather than by typing, so work left
    running is not mistaken for an idle desktop. Connections are looked for
    every five minutes rather than once a day, because a desktop used only
    during working hours has nobody connected to it at any moment a nightly
    check would happen to look.

    A bare number means days, and a unit letter overrides that: `s` seconds,
    `m` minutes, `h` hours, `d` days, `w` weeks, `M` months, `y` years, as
    systemd spells them. Case matters, because `m` is minutes and `M` is
    months. Fractions are allowed, so `0.5h` is thirty minutes. One unit at a
    time: write `90m` rather than `1h30m`.

    A value this cannot read is an error, and nothing falls back to a default.
    A session whose setting cannot be read is left running and `reap` says so
    every time it looks, rather than being stopped on a number nobody wrote.

    Connections that cannot be attributed count as somebody being there. A
    kernel built without `CONFIG_UNIX_DIAG` shows a session's connections but
    not who holds them, so there `reap` never stops a session that has one.

    The shortest window is 120 seconds. An ephemeral session takes up to 91
    seconds to shut down, because several of the desktop's helpers have to be
    killed rather than asked, so a window shorter than that cannot free a slot
    inside itself. Connections are sampled every five minutes in any case, so a
    window near the floor is noticed at the next sample rather than on time.

    Set it to 0 to never reap. That is a choice for a named session, where
    stopping one is a nap: its files and settings stay and the next connection
    starts it again.

    **It is refused for an ephemeral slot.** The same clock governs one, but
    stopping it is not reversible — the home and the profile are held in memory
    and go with the session — and reaping is the only thing that ever frees the
    slot, because a visitor who closes the tab tells nothing. With no window,
    unattended desktops accumulate until the pool is full and every visitor
    after that is refused, from one configuration line and with nothing
    reporting why. To let the pool's desktops sit longer without moving every
    session, give the pool a longer window of its own:

        hdw4s pool set HDW4S_IDLE_DAYS=30d

    Setting 0 without an instance name is refused too, on a machine that has
    ephemeral slots, since that value reaches them as well -- unless the pool
    has a window of its own, which it reads instead. Set 0 on the named
    sessions that should never be stopped, or give the pool its own window
    first.

  * `HDW4S_MEDIA_PORTS`:
    Either `proxied`, the default, or `direct`. The streaming server scatters
    connection candidates across the ephemeral port range on every address the
    machine has. `proxied` drops new inbound connections to that range, which
    closes them; `direct` leaves them reachable, which is needed only when a
    browser reaches the streaming server without a proxy in between. Since
    every desktop has a network namespace of its own (**NETWORK**), its
    candidates share one UDP port from that range, which pasta carries in;
    this setting decides who may reach it, exactly as before.

  * `HDW4S_BACKSTOP`:
    `auto`, the default, `nft` or `iptables`. What the machine-side table that
    refuses a desktop the local network is built from (**NETWORK**). `auto`
    uses `nft` where the kernel can and `iptables` where it cannot and that
    package is installed. Either other value forces that one, and where it
    cannot be built no desktop starts. Machine-wide only.

  * `HDW4S_EPHEMERAL_ON_IPTABLES`:
    `no`, the default, or `yes`. Whether visitors' desktops (the pool, and the
    template being edited) start where the table above is built from
    `iptables` marks. Between strangers that is the weaker guarantee: a tool
    that flushes the `mangle` table leaves a desktop that has got out of its
    own namespace unfenced for up to 15 minutes. `yes` is meant for a machine
    one person uses, such as a Chromebook running Linux on ChromeOS, where the
    pool is the only way to get a throwaway desktop. Read from `hdw4s.conf`
    alone, by every start; a value in the pool's or a desktop's own file is not
    read. While the marks are in force, `hdw4s check` and `hdw4s pool size` say
    which way it is set, and a visitor whose desktop is refused is told that
    visitors' desktops are not offered here. Turning it off refuses the next
    start, not the desktops already running; `hdw4s check` names those until
    they end.

  * `HDW4S_NET_ALLOW`:
    Essentials: destinations every desktop this setting applies to may reach
    whatever else is refused, as a space-separated list of
    <host>[:<port>[/tcp|/udp]] entries. An entry on the loopback, such as
    `127.0.0.1:25`, is a service on this machine itself (a local mail
    transfer agent is the usual one) and is carried into the desktop's own
    loopback on that port. Layered like every other setting: the machine's
    value, then the pool's (`hdw4s pool set`), then one desktop's. Empty by
    default. A private upstream DNS resolver is added without being listed.

  * `HDW4S_NET_LAN`:
    `refused`, the default, or `open`. Whether a desktop is refused the
    private, carrier-grade, link-local and multicast ranges (and IPv6 outside
    2000::/3). `open` lifts that; this machine's own addresses stay refused.
    Settable for the pool, a desktop or the machine.

  * `HDW4S_RESIZE`:
    Whether the desktop follows the size of the browser window. Defaults to
    true.

  * `HDW4S_LANG`:
    The locale the session runs in. Unset, the machine's own `LANG` from
    `/etc/default/locale` is used, and `C.UTF-8` only if that is absent. It has
    to be a UTF-8 locale: some terminals refuse to start otherwise.

  * `HDW4S_KEEP_ENVIRONMENT`:
    On GNOME 50 a machine can set, for every session of a user, a display,
    sound server or input method meant for another session (Crostini does, for
    its own): in `environment.d` and environment generators, which a desktop's
    own user manager reads, or in `/etc/profile.d`, which reaches it through the
    user's login shell (hdw4s runs that shell, then gnome-session from it, for a
    shell listed in `/etc/shells`). Those a desktop's manager has when it starts
    are named in its log. Whatever their source, every program a desktop runs
    gets the desktop's own `PULSE_SERVER` and no `PIPEWIRE_REMOTE`; a
    `WAYLAND_DISPLAY` or `XAUTHORITY` outside the desktop at start is taken out,
    and GNOME Shell then sets its own. `DISPLAY`, `GTK_IM_MODULE`,
    `QT_IM_MODULE`, `XMODIFIERS` and `BROWSER` are only named. This setting
    lists, space-separated, the ones to leave alone, for a machine that means
    them, such as a sound server on the network. Empty by default.

  * `HDW4S_FRAMERATE`:
    Where a session starts, and how far a client may move it from the video
    settings panel. Defaults to `30,8-60`: it starts at 30, and someone who
    wants smoother motion can ask for up to 60. A bare number is a hard ceiling
    instead, so `30` means 30 and nothing else -- which is what an administrator
    who pinned a rate gets to keep.

    Measured on one session at 1280x656, over 25 seconds, both reaching the rate
    they were given: with a GPU, 30fps cost 16% of a core and 60fps 19%; without
    one, 34% and 49%. So the upper half of the default range is nearly free on a
    machine that can encode in hardware, and costs about half a core per session
    that asks for it on one that cannot. 120 measured at 27% on hardware.

  * `HDW4S_RATE_CONTROL`:
    How the picture is spent: `crf` (the default) or `cbr`. Under `crf` a still
    screen costs little and moving content is coded to a constant quality; under
    `cbr` the stream is sent at the chosen bitrate, and a change on screen -- a
    clock ticking over included -- may be refined at that rate for up to half a
    minute. Nothing here locks it: the other mode stays on offer in the
    browser's settings panel. A pick there stays with that browser whatever
    this is later changed to, and with the desktop until it ends.

  * `HDW4S_VIDEO_BITRATE`:
    In kilobits per second: `8000` is 8 Mbit/s, the default. A bare number is
    both where `cbr` starts and the ceiling. `N,LOW-HIGH` starts `cbr` at `N` and
    lets a user move between `LOW` and `HIGH` (from 100 to 1000000, `LOW` below
    `HIGH`); the ceiling is then `HIGH`, not `N`. The ceiling is the most a `crf`
    stream may peak at and the most a `cbr` user may pick -- the streaming server
    uses one number for both. The ceiling holds `crf`
    only where the stream is encoded by x264, libvpx, SVT-AV1 or NVENC; on a VAAPI
    (GPU), OpenH264, x265 or kvazaar encoder `crf` runs uncapped, and the number
    then bounds `cbr` alone. An empty value means the default. A value edited
    into the file by hand that is not one of these forms is replaced by the
    default when the desktop starts, with a line in the journal naming the
    setting; the same goes for `HDW4S_RATE_CONTROL`.

  * `HDW4S_ENCODER`:
    Passed through to the streaming server. Leave it alone unless the picture is
    visibly wrong.

  * `HDW4S_DPI`:
    Whether the desktop's display density follows the browser's, which is what
    makes text the right size on a HiDPI screen or in a zoomed window. Defaults
    to `follow`. Set a number to pin it, which makes the server refuse the
    density a client asks for and so stops it rewriting `~/.Xresources` and
    `~/.xsettingsd` again and again; see SHARED HOME DIRECTORIES. A pinned
    number other than 96 is still applied once when the session starts, so
    both files are written that once. Pinning 96 writes neither, ever.

  * `HDW4S_SCREEN_LOCK`:
    Whether a named desktop's user may lock its screen: `off` (the default) or
    `on`. Off, locking is disabled and locked down -- Super+L, the menu entry
    and idle locking all do nothing -- because locking a remote screen protects
    little (the browser tab is the access control) and is one slip of a
    ChromeOS launcher key away. The machine's own dconf profile is kept: this
    adds one database beneath it rather than replacing it. Ephemeral desktops
    never lock: nobody could unlock them. GNOME locks only where its display
    manager, GDM, is running; without it `on` changes nothing and GNOME says so
    once. Takes effect at the next restart.

  * `HDW4S_PRINTING`:
    Where a named desktop prints: `browser` (the default) or `machine`. With
    `browser` a printed document reaches the person's own browser as a PDF and
    their own print dialog takes over, so it prints wherever they are; a
    document printed while no browser is connected waits until one is. With
    `machine` the desktop uses this machine's printers instead -- the right
    choice only for a desktop that sits next to a printer this machine can
    reach. An application talks to one print server, so it is one or the
    other. Ephemeral desktops always print to the browser. The browser queue
    uses this machine's paper size, as libpaper reports it (`PAPERSIZE`, else
    `/etc/papersize`). Takes effect at the next restart.

  * `HDW4S_INDEXING`:
    Whether the desktop's file indexer runs. Defaults to `off`, and takes
    effect only with `HDW4S_ISOLATION=profile`; without that the indexer is the
    account's rather than the session's and is left alone, with a warning. See
    SHARED HOME DIRECTORIES for why, and for what turning it off costs.

  * `HDW4S_THUMBNAILS`:
    Whether the file manager draws image thumbnails. Defaults to `off`, and
    like `HDW4S_INDEXING` takes effect only with `HDW4S_ISOLATION=profile`. The
    file manager's own `local-only` setting does not protect a network home,
    because the kernel calls NFS native; see SHARED HOME DIRECTORIES.

  * `HDW4S_MEDIA_ARTWORK`:
    Whether the Media Player panel shows the artwork of what plays: `on` (the
    default for named desktops) or `off` (the default for the ephemeral pool,
    from `/usr/share/hdw4s/pool-defaults.conf`). To show it, the streaming
    server fetches the picture the playing application names, from a file or
    over the web. A setting for the whole machine does not change the pool's
    default; `hdw4s pool set` does. Never locked: a person may turn it on or
    off for their own browser.

  * `HDW4S_STARTUP_HOLD`:
    Whether the streaming server waits for the desktop to finish starting
    before it starts. Defaults to `on`. GNOME 46 can leave a starting desktop
    black for good in two ways: input that arrives just before its desktop is
    first shown, and a screen size change in the seconds after that, before
    it has finished starting. A browser that connects early sends both. The
    wait ends when GNOME Shell signals the end of its startup, which costs
    the visitor about three seconds they spend waiting for the desktop to
    paint anyway; a shell that starts into the overview or with a dialog open
    gives no such signal, and is released eighteen seconds after its desktop
    is shown. If the desktop is never shown, the wait gives up before the
    session's start timeout and starts the stream regardless, and on a
    desktop without GNOME's compositor it does not wait at all. Each session
    logs how long it waited and why it stopped. It does not cover GNOME Shell
    being restarted while a visitor is connected.

  * `HDW4S_HIDPI`:
    How a high-density client is handled: `scale` (the default) asks for the
    size of the browser window and lets the browser stretch the result, which
    is correct size and slightly soft; `native` asks for the client's full
    device resolution, which is pixel-exact and, on GNOME, half size. See
    SHARED HOME DIRECTORIES for why the desktop does not scale itself.

  * `HDW4S_MICROPHONE`:
    Whether these desktops may be heard. Defaults to `yes`: the browser asks its
    user for the microphone when a program on the desktop opens it, and lets go
    of it when the program does. The side menu can switch it off. Nothing is
    asked for, or sent, as the page connects. `no` passes
    `microphone-enabled=false|locked` to the streaming server -- the one
    condition on which it refuses microphone data outright, so a desktop cannot
    be listened to by a client that asks nicely or through a flaw in the page;
    it was the default in 2.8 and earlier. Read when a session starts, so a restart
    applies it.

  * `HDW4S_WEBCAM`:
    Whether these desktops may see a camera. Defaults to `yes`: the browser asks
    when a program opens the camera, and the V4L2 interposer is
    preloaded into the session's applications: a container has no camera and no
    kernel device for one, so the interposer answers a program's camera calls,
    out of a socket the streaming server serves. It is deliberately **not**
    preloaded into the streaming server, the other end of that socket. `no`
    passes `webcam-enabled=false|locked`, refused as the microphone's is; it was
    the default in 2.8 and earlier. Read when a session starts.

  * `HDW4S_APP_NAME`:
    The name of the app a browser installs from this desktop, and of its tab.
    Defaults to `Desktop:` <instance>, and for the pool to the plain word
    `Desktop`. Up to 60 characters.

  * `HDW4S_APP_ICON`, `HDW4S_APP_COLOR`, `HDW4S_APP_ACCENT`, `HDW4S_APP_LETTERS`:
    The app's icon: `upstream` (the default, the streaming server's own), or a
    design from `hdw4s icons`; its colour and, for the designs that have one,
    a second colour, each a name from `hdw4s icons` or `#RRGGBB`; and up to
    three characters drawn into it. See **THE INSTALLED APP**.

  * `SELKIES_VERSION`:
    Pin a Selkies release and stop following upstream.

## RUNNING SOMETHING AS ROOT

`sudo` works the way it does everywhere else. `sudoers` and PAM decide who may
use it, a password is asked for and a wrong one is refused, and this package
adds no rule, wrapper or exception of its own.

It did not always, and the reason is worth keeping because it looked
deliberate. Until 1.2 the session unit's capability bounding set held
`CAP_NET_RAW` and nothing else. A setuid-root program without `CAP_SETGID`
cannot change group, so `sudo` failed at `unable to change to root gid` --
before `sudoers` was consulted, before anyone was asked for a password, and
with nothing said about why. An administrator's own desktop refused them root
while `sudoers` said they could have it.

That read as a security control and was not one. A setuid-root program reaches
uid 0 whatever the bounding set says, because the kernel grants the uid at
`execve`; and a process with uid 0 owns every root-owned file through the
ordinary permission bits, needing no capability to do it. Run under exactly
that bounding set, a setuid-root test binary reported:

    euid=0  caps=cap_net_raw=ep
    /etc/shadow                       r : OK
    /etc/sudoers                      r : OK
    /root/canary                      w : OK
    /etc/systemd/system/probe.service w : OK

The missing capability stopped the *group* change, which only programs on the
legitimate path -- `sudo`, `su`, `login` -- ever ask for. It could not deny
root to anybody `sudoers` denies it to. It could only deny it to the
administrators `sudoers` allows.

What does constrain a root process inside a session is the unit's sandbox, not
its capabilities. `ProtectSystem=strict` makes the file system read-only apart
from the session's own directories, so the writes above fail there -- with one
exception: it leaves `/run` writable, and the machine's `/run` is what a session
sees there, so a root process in a session can write in it. Devices are hidden
and kernel tunables are not writable. `CAP_SYS_ADMIN`, `CAP_SYS_MODULE`
and `CAP_NET_ADMIN` are still out of the bounding set, so mounting, loading a
module and reconfiguring the network stay impossible for uid 0 in a session.

That sandbox stops nobody `sudoers` allows -- a root process can always ask
systemd for one outside it -- so for an administrator it is only in the way:
`sudo apt install` fails with "Read-only file system". Root on the machine is

    sudo hdw4s-root                  # root's shell
    sudo hdw4s-root -- <command>...  # one command

which runs outside the desktop, as an `ssh` login to the machine would: its file
system, devices and network. It keeps what the terminal means: the desktop's
`/tmp` (where the display lives, so a graphical program as root can open
windows), the current directory, the environment `sudo` leaves, and a terminal
when there is one. It stops when the desktop stops, its exit status is the
command's, a signal included (`^C` gives 130), and the journal names it
"hdw4s-root for <user> in <desktop>". `sudoers` decides who may run it, as for
any other command; it offers nothing to anyone `sudoers` does not already let
run a shell as root. In an ephemeral desktop, where nobody can `sudo`, it
refuses; outside any desktop it simply runs the command.

**A desktop whose account can `sudo` is a desktop whose compromise is root.**
That is true of any Linux machine. What is particular here is that the desktop
is reachable through a reverse proxy, so more people are in a position to try.
If an account should not administer the machine from a browser, say so in
`sudoers`: that is where an administrator looks for the answer, and it is the
only place that decides it.

## SHARED HOME DIRECTORIES

A GNOME session assumes it is the only one using its home directory. That
assumption breaks when the same home is mounted on more than one machine and a
desktop runs against it on each -- the case this section exists for, and the
one way an account gets more than one desktop. Those sessions then write
the same settings database, the same keyring and the same metadata stores. None
of those are safe to share, and the settings database and the metadata stores
use memory-mapped and journalled files that are documented not to work over NFS
at all.

Setting `HDW4S_ISOLATION=profile` keeps the shared home for the user's files
and data but moves the session's settings, state and cache to a private
directory on local disk -- all of them but three paths the streaming server
builds from the home directory itself, which no XDG variable reaches.
Concretely, the session gets its own `XDG_CONFIG_HOME`, `XDG_STATE_HOME`,
`XDG_CACHE_HOME` and dconf profile, its own X authority cookie and its own audio
server socket. `XDG_DATA_HOME` stays the home's own `~/.local/share`.

Config, state and cache move together. Leaving the config home shared and
redirecting dconf on its own was tried and abandoned, because it needs a service
that has to answer before any setting can be read, and it leaves a lock beside
its database that a killed session does not clean up. What this does not cover
is a path a program builds from the home directory rather than from these
variables. Some input-method configuration hardcodes `~/.config` that way, and
so does the streaming server.

The data directory stays in the home because it holds what has to follow the
user from machine to machine: programs installed into the account, whose
launchers in `~/.local/bin` name it, and the user's own data. Moved to one
machine's disk, a program installed or updated from the desktop left every other
machine mounting the home with a launcher that pointed nowhere. Three things in
it are kept on this machine instead, each by its own mechanism, in the profile's
`data` directory:

    the keyring           two desktops sharing one keyring file lose each
                          other's writes, and this one has its own password
                          (see the keyring command); every way the daemon can
                          be started is pointed at the profile
    Firefox, Thunderbird  their profiles, through the wrappers, which refuse
                          to start rather than fall back to the shared one,
                          and refuse a snap package, which cannot keep its
                          profile anywhere but the home, and cannot run in a
                          desktop at all (see LIMITATIONS)

The service files that change what the desktop starts -- the indexer switched
off, the keyring pointed at the profile -- are written into the session's
runtime directory, ahead of the system's in `XDG_DATA_DIRS`, and never into the
home, where they would change what every other machine starts.
`/usr/share/hdw4s/shared-stores` lists what is kept on the machine, what is
shared on purpose and what is known to misbehave when shared; lines in
`/etc/hdw4s/shared-stores` add to it.

What stays shared:

    Documents, Desktop, Downloads, Pictures, Music, Videos
    ~/.local/share: programs installed into the account, desktop entries,
        icons, shell extensions' files, the Trash, recently used files,
        mail, contacts and calendars kept by Evolution, photo libraries
    everything else in the home directory, including ~/.ssh

A program that keeps a database in the home and is run on two machines at once
shares it the way it would on any two machines sharing a home; this does not
change that. Container and virtual-machine storage under `~/.local/share`
(Podman, Docker, libvirt, Boxes) is known not to work on NFS and is left where
it is. Two more places were never moved and still are not: `~/.pki` (the
certificate database Chrome uses) and `~/.var/app` (each Flatpak application's
own files).

Which of those folders a home has, and where they are, belongs to the home:
`~/.config/user-dirs.dirs` and `~/.config/user-dirs.locale` say it. A named
desktop with its own profile reads and writes a copy of both in the profile,
as every program in it expects, and keeps that copy in step with the home's
in both directions while it runs. So a folder moved inside the desktop the
supported way -- `xdg-user-dirs-update --set`, or an answer to the "Update
standard folders" dialog -- reaches the home within seconds, and from there
every desktop on the same home, including one already running on another
machine. Which side changed is decided by content, never by the clock; when
both did, the home's copy wins and the journal says so. Those two files are
all this writes in the home: it never creates `~/.config`, and it never
replaces either file where it is a symbolic link. While the home has a
`user-dirs.dirs`, the profile's `user-dirs.conf` switches off the login run of
`xdg-user-dirs-update`, so that no machine recreates default folders in a home
whose owner moved or hid them; a home without one still gets the usual first
run, and its result is carried home.

That last line covers files the software writes as well as the user's own, and
three of them come from the streaming server rather than from the desktop:

    ~/.Xresources   written when a client reports its display density.
                    The user's own lines survive; their Xft.dpi is replaced.
    ~/.xsettingsd   written on the same trigger, and rewritten whole, so
                    anything already in it is lost. Nothing on a GNOME
                    system reads it, and the daemon that would is not part
                    of this package.
    ~/Desktop       would be created at startup as the destination for file
                    transfers, which this package does not enable. Pointed
                    at the session's runtime directory instead, so it is
                    not created here at all.

A high-density client is a related trap. The desktop does not scale itself:
GNOME works its scale out from the monitor's physical size, a virtual monitor
reports none, and GNOME therefore stops at 1. Asking the streaming server for a
higher DPI does not help either, because on GNOME that reaches only the X
resource database, which the settings daemon owns. So a client on a 2x screen
asking for its full device resolution gets a desktop at half size. `HDW4S_HIDPI`
defaults to `scale` for that reason.

The indexer is a separate matter, and is off by default -- see
`HDW4S_INDEXING`. On a home shared between machines it is work without an
answer: every machine crawls the same tree over the network, each keeps its own
copy of the result on local disk, and none of them sees a change made from
another machine, because the only change notification it has is inotify and
inotify does not cross NFS. It is not removed and not masked: the package is a
hard dependency of the file manager, and masking it would reach the account's
real login session on the same machine. The session sets the keys that
Settings -> Search -> Search Locations writes, so a user can turn it back on for
their own session where they would think to look -- until the desktop next
starts, because while `HDW4S_INDEXING` is `off` they are written again at every
start; the setting is the lasting way. The cost is that searching
inside documents stops working; searching by name still works, but walks the
tree instead of consulting an index.

Thumbnails go the same way and on weaker grounds, which is worth stating.
The file manager's own setting is `local-only`, which sounds like the
protection a network home wants and is not: `local` there means the kernel
calls the filesystem native, and it calls NFS native. So the default reads
every image in a browsed directory in full, over the network. Against that:
the result is cached in the profile and the profile persists, so it is a cost
per machine rather than per session; the file manager skips anything over its
own size limit; and this is something a user can see and probably wants. What
tips it is that a desktop delivered as a video stream pays for a wall of
thumbnails twice, once over the network and again in the encoder.
`HDW4S_THUMBNAILS=on` gives them back; while it is off, the file manager's own
preference is set again at every start.

The first two are what `HDW4S_DPI` set to a number stops -- `96` stops them
outright, another number still applies itself once at startup and writes them
that once -- at the cost of a desktop that no longer scales to a HiDPI or
zoomed browser. It is left following by default
because that cost falls on everyone who opens a session, while these two files
matter only to an account that keeps something in them.

Existing settings can be carried across once with `hdw4s seed`, which is the
only supported way to populate a profile from a home directory and does not run
by itself.

What becomes per-session:

    desktop appearance, which extensions are on, keyboard shortcuts
    saved passwords and online accounts (a separate keyring; see the keyring command)
    browser profile, history and open tabs

One consequence is worth planning for: browsers download some data per
profile, and an isolated session is a new profile. A current Chrome fetches an
on-device language model of nearly three gigabytes that way, so a machine
running several isolated sessions holds several copies of it on local disk and
fetches each one over the network. Where that matters, it can be turned off
for every session at once with a browser policy, which is a decision for the
administrator rather than something this package should make.

That split is not a compromise that can be tuned away. Those components conflict
precisely because they are shared, so the only way to stop the conflict is to
stop sharing them.

## THE INSTALLED APP

A browser can install a desktop as an app, and a person with several on one
device tells them apart by the name and the icon on the shelf. Both are set per
desktop, or for the pool with `hdw4s pool set`:

    hdw4s set alice HDW4S_APP_NAME='Alice at work' HDW4S_APP_ICON=monitor \
              HDW4S_APP_COLOR=teal HDW4S_APP_LETTERS=W
    hdw4s pool set HDW4S_APP_ICON=hazard HDW4S_APP_LETTERS=Lab

There are two families of designs. The plain one is a coloured tile with one
white or black symbol, alike in style. The varied one is small scenes and bold
patterns, light and dark, drawn to look unlike each other at a glance. In both,
letters and shape tell icons apart where colour cannot: at the size of a tab,
and for an eye that does not see the difference. `hdw4s icons --pick` shows
them in a window and sets the one chosen; `hdw4s icons --sheet` draws them all
into a file.

The streaming server answers `/manifest.json` itself and names every desktop
"Desktop" there, so a named desktop's name reaches a browser through the reverse
proxy: the block `hdw4s proxy` prints answers it with the manifest hdw4s writes.
Without that `location` the tab and an installed app read "Desktop", never the
streaming server's own name. The pool needs no proxy step: its router answers
the pool's manifest and icons itself, from the pool's settings, and a change
applies at once.

An app installed from the pool is the whole pool, whichever desktop it was
installed from: it starts at the front door, which shows the browser's own
desktops or starts one if it has none, and every desktop of the pool opens in
its window. An app installed from a pool desktop by an earlier release is only
that desktop, which ends; remove it and install again.

A change applies at once and disturbs no running desktop: the session's
manifest and icons are rewritten, and its page is not. A proxy on another
machine holds a copy of the manifest, which `hdw4s proxy` prints again. The tab shows the new
icon when the page is next loaded. An app already installed is the browser's to
update, and Chrome asks first: the change waits under "Review app update" in
the app's menu. The browser looks for a change whenever it loads the desktop's
page. The icon is drawn by root with librsvg from the settings
alone; nothing a person uploads is drawn.

## DISPLAY AND PORT ALLOCATION

A session's TCP port comes from a slot recorded in `/etc/hdw4s/instances`. The
slot is assigned when the session is first enabled and never moves, so a reverse
proxy and a firewall can both be configured against it and stay valid when
accounts are added or removed.

The X display number is *not* allocated. Where a session has an X server of its
own, that server picks the first free one
itself and reports it back, which is the only way to claim one without a race.
Nothing outside the machine ever sees the display number, so it does not need to
be predictable.

## THE EPHEMERAL POOL

There are two kinds of session to configure: **named sessions**, one per person,
each with its own hostname; and **the ephemeral pool**, which grows as it is
used and whose sessions nobody provisions.

The pool is configured as **one thing**, not slot by slot. Visitors arrive at a
single hostname for the whole pool and are given a session from it.

  * **One hostname for the pool.** Slots have no hostnames of their own. Giving
    one its own name and pointing a proxy at it defeats the arrangement.

  * **The pool chooses, and remembers.** A returning visitor is given back the
    session they already have rather than a new desktop on every arrival, and
    where that cannot be decided safely the visitor is asked rather than acted
    on. Reaching a slot directly skips that decision entirely.

  * **A desktop that does not start says so.** The visitor waits on a page
    that says it is starting; if the start fails, that page says it could not
    be started (or, where `HDW4S_EPHEMERAL_ON_IPTABLES` keeps visitors off this
    machine, that visitors' desktops are not offered here) and the seat is
    free again at once. The page names no reason; the journal of
    `hdw4s-net@<seat>` and `hdw4s-ephemeral@<seat>` has it.

  * **A slot must not be reached directly.** Not by a reverse proxy, not by
    anything else. The sockets under `/run/hdw4s/proxy/` belong to the pool.

  * **Seats have no port.** They are reached over filesystem sockets, so they
    take nothing from the `HDW4S_BLOCK_SIZE` port block, which is for named
    desktops; their rows in the slot table are numbered from 1000.

  * **How many slots.** A fresh install mints **one** and offers none until
    the pool is given a size; one is the number that is safe on a machine the
    package knows nothing about. The ceiling is **99**, and it is the user-id
    window rather than a policy: slots take consecutive ids from
    `HDW4S_EPHEMERAL_UID_BASE` inside 60900-60999, and the top of that window
    is kept for the template-authoring slot. `pool size` refuses a number
    beyond it before changing anything.

    An idle slot costs an entry under `/run` and nothing else. An occupied one
    costs about **560 MB** -- measured across sixteen concurrent attached
    desktops on this project's own image, flat from the first to the sixteenth --
    so the number a machine can *serve* is its free memory divided by that,
    which is usually far smaller than the number of slots it is safe to *mint*.
    The per-session sizes are ceilings rather than consumption: the same
    desktops used about 21 MB of a 3.5 GB allowance.

    **The slot count is the only admission control there is.** Nothing asks
    whether the machine can afford a desktop before starting one, so a pool
    larger than the machine can serve is a machine that will run out of memory
    rather than one that turns somebody away. Measured on a 16 GiB container
    with no swap and a pool of 32: served normally to 18, slower from 19, and at
    28 the kernel's OOM killer began choosing victims inside desktops, which
    leaves a unit reporting `active` behind a blank screen. Size the pool for
    the machine.

  * **Changing the size.** `hdw4s pool size N`, and nothing else. Three
    things describe the pool -- `HDW4S_EPHEMERAL_SLOTS`, which the next boot
    mints identities from; the identities themselves, under `/run`; and one
    row per seat in the slot table, which is what visitors are offered -- and
    the command changes all three, in an order that an interruption cannot turn
    into a seat that is offered and cannot start. Seats go from the top
    because the setting describes seats `0` to `N-1`. A seat a visitor is using
    holds the pool at one above it until that desktop ends; `hdw4s pool size`
    with no number shows which.

  * **Seats are named `_hdw4s_0`, `_hdw4s_1`, ...** -- fixed, and a name no
    person's account can have. Nobody types one: `pool size` chooses the
    seats and `list --seats` shows them. A slot table that offers a row typed
    `ephemeral` under any other name is refused: at boot no seat is minted and
    `hdw4s-ephemeral-slots.service` fails naming the rows, and `hdw4s check`
    fails the same way. `hdw4s pool size N`, with the size the machine already
    has, replaces them; then `systemctl start hdw4s-ephemeral-slots.service`.

  * **Settings belong to the pool, not to a seat.** `hdw4s pool set` writes
    the one file every ephemeral desktop reads; `set` with a seat's name is
    refused.

  * **The credential belongs to the pool, not to a slot.** A reverse proxy
    presents one credential to reach the pool; individual slots have none and
    cannot be given one, which is why `auth` refuses for a slot.

### The pool's credential

The pool reads one credential from `/etc/hdw4s/demux.auth.cred`. Nothing creates
that file for you: it is a site's own secret, shared with the reverse proxy, so
the package has no business inventing one. **Without it the pool refuses to
start**, and says so in the journal rather than serving without authentication.

It holds one line, `user:password`, with no trailing newline required, and should
be `0600` and owned by `root`. Both halves are yours to choose; the proxy has to
present the same pair.

    ( umask 0077
      printf 'front:%s' "$(head -c48 /dev/urandom | base64 | tr -d '\n=/+' | head -c32)" \
        > /etc/hdw4s/demux.auth.cred )

Nothing reads the user name except the comparison, so it may be anything that
does not contain a colon; the colon is the separator.

**Rotating it takes three steps and the third is the one people forget.** Write
the new value here, put the matching pair in the reverse proxy, and then restart
the pool. It reads the credential once, at startup, so a file changed underneath
a running pool changes nothing until then, and the proxy will be refused with
`401` in the meantime.

`hdw4s pool proxy` prints the reverse-proxy configuration for the pool.

The pool is served by a unit named `hdw4s-demux`, which is where it appears in
`systemctl` output and in the journal. Nothing else requires that name.

## THE SHARED DROP AREA

Off unless the administrator turns it on. With it on, every desktop on the
machine, named and ephemeral, sees `/shared`: a directory each of them may read
and write, for handing a file from one desktop to another. The machine's
administrator sees the same table at `/shared` too (see **For the
administrator** below).

**On one machine, this is the whole of the setup:**

    HDW4S_SHARED=tmpfs

in `/etc/hdw4s/hdw4s.conf`, and a reboot. The table is then memory of its own,
`HDW4S_SHARED_SIZE` big (10% of this machine's memory unless set), emptied by
every reboot. Nothing else is needed, and nothing below about stores, sweepers
or containers applies.

It is a picnic table, not a file server, and turning it on deliberately weakens
what desktops can do to each other. Anybody may leave, take, replace or alter
anything there, and nothing about an item is promised, not even that it will
still be there. Tell users so. A file taken from the table is as untrusted as
anything else on it -- that holds for the administrator's own copies too.

What is kept is that the table cannot be turned against the rest of the
machine. It is a filesystem of its own, so no hard link can reach it from a
home, and it is mounted `nosymfollow`, `noexec`, `nosuid` and `nodev`: the
kernel follows no link there and nothing there runs by being opened. Only
regular files and directories are kept; anything else is removed. A program
that resolves links itself, instead of asking the kernel to, could follow one
in the moment before the sweep removes it. A program can still be given a file
from there to read, as a person can be given a document; that is not something
a mount option stops.

### Settings

All are read at boot, by `hdw4s-ephemeral-slots.service`: reboot after changing
one.

  * `HDW4S_SHARED`:
    `off` (the default), `tmpfs` or `source`. Off means nothing is mounted, no
    desktop sees `/shared`, and no file of the feature exists.

  * `HDW4S_SHARED_SIZE`:
    `tmpfs` only: an absolute size (`512M`, `2G`) or a percentage of this
    machine's memory (`10%`, the default). The percentage is worked out from
    `/proc/meminfo`: handed to the kernel, it would be taken of the host's
    memory in a container. The number of files is capped in proportion (one per
    16 KiB), because a size alone does not bound what empty files cost. What is
    stored counts against the memory of whoever wrote it.

  * `HDW4S_SHARED_SOURCE`:
    `source` only: the root of a store an administrator provides, already
    mounted. See **The store** below.

  * `HDW4S_SHARED_SWEEP`:
    `local` (the default) sweeps the table on this machine. `external` is for a
    store shared between machines, where exactly one machine -- the one holding
    the storage -- sweeps it, and every other runs no sweep.

  * `HDW4S_SHARED_IDLE`:
    An item goes once nobody has read, written or changed it for this long
    (default `30m`; the syntax of `HDW4S_IDLE_DAYS`, a bare number is days).
    An empty directory goes once nothing has been added to it or removed from
    it for this long; merely listing it does not count, or browsing would keep
    every empty directory for ever. A time in the future, from a clock that is
    wrong or a file stamped by hand, is not believed.

  * `HDW4S_SHARED_MAX_AGE`:
    And whatever happens, an item goes once it is this old (default `7d`),
    counted from when it was created. `0` is refused: what is left there is
    removed in the end. On a filesystem that does not record when a file was
    created this is not enforced, and the sweep and `hdw4s check` say so.

### What runs

  * **The sweep**, every two minutes (`hdw4s-shared-sweep`; see
    hdw4s-shared-sweep(8)). It makes every item readable and writable by
    everyone -- desktops create files private to their owner, and a copy keeps
    its mode -- and removes what has expired. Where the kernel allows it, a
    watcher widens new items as they appear, so the two-minute wait is the
    exception. With `HDW4S_SHARED_SWEEP=local`, the expose service below keeps
    both running while the table is shown: one stopped by an upgrade or by
    hand is started again within 30 seconds. `hdw4s check` is red while the
    sweep is not running -- nothing would ever expire -- and warns while the
    watcher is not.

  * **`hdw4s-shared-expose.service`**, every 30 seconds. Desktops bind
    `/run/hdw4s/shared` as `/shared`; this binds the store's `table` onto that
    directory once the store passes the guard, and takes it away again when the
    store stops answering, is not mounted, or has lost a mount flag. A desktop
    that is already running sees the table arrive and leave. It only ever
    unmounts a mount it made itself and recorded: anything else found mounted
    at `/run/hdw4s/shared` is left where it is, named in its log, and
    `hdw4s check` is red until somebody removes it.

**It fails soft.** While there is no acceptable store, desktops start as usual
and see an empty `/shared` they cannot write to. A desktop started in the few
seconds after a network store stops answering, before the next run notices, may
still fail to start; that run then takes the store away.

**That needs a store that fails rather than hangs.** Mount a network store
`soft`; NFS mounts are `hard` unless told otherwise. A store that stops
answering without failing -- a `hard` NFS mount, or a FUSE filesystem whose
daemon has stopped -- also stalls the run that would take it away, so `/shared`
stays bound to it, and every desktop started until the store answers again
hangs at start. `hdw4s check` warns about an NFS store mounted `hard`.

`/run/hdw4s/shared` itself is made at every boot, empty and root's, whether the
feature is on or not. **Do not delete it**: every desktop with `/shared` then
fails to start (226/NAMESPACE), on purpose -- the alternative systemd offers,
an optional bind, would leave a `/shared` on the root filesystem writable by
every desktop. `systemd-tmpfiles --create` makes it again, but root's
`/shared` keeps showing the deleted one until the next boot, and `hdw4s check`
is red until then.

**For the administrator:** in the root namespace `/shared` is a read-only
view that shows the table only while it is guarded: the boot makes it, as a
read-only bind of `/run/hdw4s/shared` that receives whatever is bound there and
nothing else, so the table appears and leaves with the expose service's bind.
While no table is shown it is empty and refuses writes; while one is, it is the
table, writable as the desktops' is. Copy out with a plain `cp`; there is
nothing on the table but regular files and directories. Expiry applies to what
the administrator leaves there, too. **Give the tools the store path, never
/shared** -- `hdw4s-shared-sweep --dir` takes the store's own mount or
`/run/hdw4s/shared`.

That view is made only while no table is shown yet: made later, it would keep
the table after the expose service takes it away. So turning the feature on
with an upgrade, or reinstalling while a table is shown, leaves it for the next
boot, and says so. A `/shared` that was there before the feature made one (an
administrator's own) is left alone; desktops see the table there, root does
not, and `hdw4s check` says so. Turning the feature off removes the view and
the directory again, if this feature made them and once no desktop is running:
removing it under a running desktop would take `/shared` away from that
desktop. Do not remove `/shared` by hand while desktops run, for the same
reason.

**Never unmount `/shared` in the root namespace by hand.** Every desktop, and
every service systemd starts in a namespace of its own, holds a copy of that
view. Unmounted while a table is shown, the copy of the table on each is left
behind in those namespaces: it no longer goes away when the table is taken
away (a lost flag, a dead store, `apt remove`), and it keeps the store busy.
Nothing on the machine can see it from outside those namespaces. `hdw4s check`
is red once it notices the view was unmounted. To repair it, restart every
desktop and namespaced service started since the boot, or reboot. To take the
view away on purpose, turn the feature off and reboot.

### The store

In `tmpfs` mode the package makes the store itself, at
`/run/hdw4s/shared-store`, with a root only root can enter: desktops reach the
table through `/shared` and no other way. The front door's router, the one
process here that strangers on the network talk to, has no use for the table; it
is hidden from it at start, but a table bound again later (after an outage, say)
becomes visible to it until the router restarts. In `source` mode,
`HDW4S_SHARED_SOURCE` names one, and it must be exactly this, or it is refused
and `/shared` stays empty:

  * **A whole filesystem of its own**, mounted at `HDW4S_SHARED_SOURCE` -- not a
    directory inside some other filesystem, which would let a hard link reach
    whatever else is on it.

  * **Its root owned by root**, not writable by group or others, holding
    `table/` (mode 0777, not sticky: the sticky bit would stop anyone replacing
    or taking an item) **and nothing else**, apart from a `lost+found` or a
    `.zfs`. Only `table` is ever shown to desktops or swept. Inside an
    unprivileged container a root owned by the host's root shows as the
    overflow uid (usually 65534, `nobody`), and is accepted as root's.

  * **Mounted `nosymfollow,nodev,noexec,nosuid` and `strictatime`.** On NFS,
    `strictatime` is the server's business rather than the client's: the
    server's filesystem must record every access (for ZFS, `atime=on
    relatime=off`), which nothing on the client can verify. Where a flag is
    missing the package adds it to that mount in place, once, and logs it --
    never a second mount beside it.

A store not mounted at all leaves the empty directory underneath, which is not
a filesystem's root and has no `table`, so it is refused rather than used.

### Sharing one table between machines

Mount the store **on the host**, with the flags, and bind it into each
container, carrying the flags on the bind. If the store is on another machine,
the host mounts it over NFS. In each container set `HDW4S_SHARED=source`,
`HDW4S_SHARED_SOURCE` to where the bind lands, and `HDW4S_SHARED_SWEEP=external`;
install `hdw4s-shared-sweep` on the machine that holds the storage and run its
sweep there, and nowhere else. The package in a container checks what it is
given and does nothing else, unless a flag is missing.

  * **LXC, and Proxmox VE** (in `/etc/pve/lxc/<id>.conf`), one line per
    container, the container path without its leading slash:

        lxc.mount.entry: <host store> <path in container> none bind,create=dir,optional,nosymfollow,nodev,noexec,nosuid,strictatime 0 0

    **The host mount must already carry all of these flags** (`nosymfollow`,
    `nodev`, `noexec`, `nosuid`, `strictatime`); the entry can only pass them
    through. If any of them differs -- a host mount that is `relatime` while
    the entry says `strictatime` is enough -- the container receives the bind
    with **no flags at all**, `optional` hides that the remount failed, and
    hdw4s refuses it: `/shared` stays empty. Verify inside the container:

        findmnt -o TARGET,OPTIONS <path in container>

    `optional` lets the container boot when the host path is missing; the
    guard then refuses the empty directory, which is the fail-soft case. On
    Proxmox VE a `mpN:` mount point also works, but takes part in snapshots,
    backups and migration, so the entry above is preferred.

  * **Incus and LXD:** a disk device whose source is the host's flagged mount.
    Whether it carries the flags through, or behaves like an LXC entry when
    one differs, has not been measured: verify with `findmnt` inside.

  * **A virtual machine:** an NFS mount carrying the flags, for example
    `nosymfollow,nodev,noexec,nosuid,soft`.

**For migration or high availability**, the host path in the entry must name
the same store on every node the container may run on: present the store at
one path everywhere -- locally where the storage is, over NFS elsewhere.

### Caveats

  * **In a container, `nosymfollow` holds against the container's users, not
    against its root.** The other three flags arrive locked from the host, but
    container root can remount without `nosymfollow`. The guard notices at its
    next run and takes the table away; it catches accident and
    misconfiguration, not a hostile root, who is trusted with the machine.

  * **Reads served from another machine's NFS cache do not count as use.** The
    server records the first read and not the ones after it, so an item only
    ever read from a machine that is not the storage host can expire
    `HDW4S_SHARED_IDLE` after it was last written or first read.
    `HDW4S_SHARED_MAX_AGE` is unaffected. The optional usage relay of
    hdw4s-shared-sweep(8) closes this; without it, nothing else changes.

  * **An NFS store should be mounted `soft`.** A `hard` mount that stops
    answering blocks everything that touches it until it answers again, and
    `hdw4s check` warns about one.

### hdw4s check

Red when `/shared` is on and nothing is bound at `/run/hdw4s/shared`, when what
is bound fails the guard, when `HDW4S_SHARED` or its expiry settings cannot be
read, and when nobody is sweeping: some item has gone unused for longer than
`HDW4S_SHARED_IDLE` plus two sweeps -- on a machine with
`HDW4S_SHARED_SWEEP=external`, the only sign it has that the sweeper elsewhere
has stopped. A warning, not a failure, for a store more than 90% full, an NFS
store mounted `hard`, a filesystem that does not record creation times, and
for a day after the table was taken away
for a lost flag and bound again ("drift healed at ..."): a repair is never
silent. In `tmpfs` mode it also says how big the table is, default or not.

Red, too, when `/shared` in the root namespace is anything but the read-only
view of `/run/hdw4s/shared` described above -- a view that kept the table after
it was taken away, one whose source was deleted, one that is writable, or
anything else mounted there -- and when the feature is on and the boot left no
view at all. A view left for the next boot is a warning; an administrator's own
`/shared` is named, not counted.

## TRANSPORTS

How the reverse proxy reaches a session, in decreasing order of how much the
machine itself can guarantee.

  * **Unix socket** (`hdw4s transport` <instance> `unix`):
    The session listens only on loopback, and systemd exposes it at
    `/run/hdw4s/proxy/<instance>.sock`, owned by the group named in
    `HDW4S_PROXY_GROUP`. Who may connect is then a question of file
    permissions: a process that cannot open the socket cannot reach the
    session at all, whatever address it comes from and whatever it claims to
    be. There is no shared secret to leak and no address to spoof.

    This is the right answer whenever it is available. It requires the proxy
    to be on the same machine, or to be able to see the same filesystem. For an
    ephemeral slot it is the only answer: a visitor reaches one well-known
    hostname and the pool on this machine chooses the slot, so there is
    no caller outside the machine for a port to serve -- and a port would be open
    to every account in the container, which is not a caller the session has.

    Two containers on one host can share a socket if the same directory is
    bind-mounted into both and they use the same user-id mapping, which is the
    usual default. It then behaves exactly as it would locally: file
    permissions decide who may connect, and `SO_PEERCRED` reports the peer's
    identity translated correctly into the reading side's namespace. Containers
    with *different* id mappings see different ownership on the same file, and
    that is where the arrangement stops working.

  * **TCP with a proxy credential** (`tcp` plus `hdw4s auth`):
    For a proxy on another machine. The firewall restricts which addresses may
    connect, and the session additionally requires a secret that only the proxy
    knows, injected by it as a header. An attacker who defeats the address
    check -- by spoofing, or simply by being on the same network -- still does
    not have the secret.

    The secret crosses the network in the clear on each request, so it is
    worth pairing with something that makes the path itself private, such as a
    point-to-point encrypted tunnel between the proxy and the session's host.

    It is also worth making the address check mean something. Where the
    network can pin each host to the addresses it was assigned, a neighbour can
    no longer claim to be the proxy, which is otherwise the easy way past an
    address list. Most hypervisors and many switches offer some form of this;
    consult their documentation, and check afterwards that a dynamically
    assigned address has not been left out.

  * **TCP alone** (`tcp`, the default):
    The firewall's address list is the only control. Adequate on a network
    where nothing untrusted can route to the machine, and the weakest of the
    three otherwise.

## NETWORK

Every desktop, named or ephemeral, runs in a network namespace of its own,
made when it starts and removed when it stops by `hdw4s-net@<instance>.service`,
which the desktop's unit pulls in. The namespace has its own loopback, so a
program reaching its own helpers over `127.0.0.1` works; nothing listening on
the machine -- its loopback, its addresses, other desktops -- can be reached from
inside. Its one way out is pasta(1), from the passt package, which carries the
desktop's connections out as its own.

Out of the namespace a desktop reaches the public internet and nothing else,
unless `HDW4S_NET_ALLOW` names essentials, `HDW4S_NET_LAN=open` lifts the
private-range refusal, or a named desktop holds a grant (`hdw4s lan grant`).
Refused: 10/8, 172.16/12, 192.168/16, 100.64/10, 169.254/16, 224/4, 0/8,
240/4, IPv6 outside 2000::/3, and this machine's own addresses. A refused
connection fails at once, with "connection refused" for TCP and an ICMP error
otherwise: the refusal is made inside the namespace, by the desktop's own
kernel. A second table on the machine's side, keyed on the control group of
the pasta processes, refuses the same ranges whatever the namespace's own
table says.

A desktop does not start without its namespace, both tables and pasta. In an
unprivileged LXC container that needs `/dev/net/tun` passed in from the host;
without it the desktop's start fails with a message naming the fix. On a kernel
older than 6.11 inside a container nft cannot key the machine-side table on a
control group; unless it can be built from `iptables` marks (below), a desktop
refuses to start rather than run with only the table inside its own namespace,
which its occupant may be able to remove, and `hdw4s check` says so. Neither
table holds against somebody who is root on the machine itself, which `sudo` on
a named desktop amounts to. The desktop's
`/etc/resolv.conf` names the machine's upstream resolvers, since the namespace
cannot reach a loopback stub.

Where the kernel lacks nft's matches, as under Linux on ChromeOS, that table is
built instead from marks that `iptables` sets on what pasta sends, if the
`iptables` package is installed; without it no desktop starts. `hdw4s check`
and every start say which is in force, and why; a start refuses a table built
for the other way. A kernel that gains the matches moves to `nft` at the next
start or stop of a desktop, or within 15 minutes (`hdw4s firewall --restore`),
and the marks are removed. Once `nft` has been used since boot, a probe that
fails later does not move the desktops onto marks. `HDW4S_BACKSTOP=nft`
refuses rather than fall back; `iptables` forces the marks even where `nft`
would work, for this table only.

The marks refuse the same destinations, and every start proves it by trying to
reach this machine from where pasta runs. They give up three things. The marks
are in the `mangle` table, which other firewall tools use too: one that flushes it opens
the local network to the running desktops until `hdw4s firewall --restore` runs,
which a timer does every 15 minutes. Visitors' desktops do not start, unless
`HDW4S_EPHEMERAL_ON_IPTABLES=yes`. And
`HDW4S_MEDIA_PORTS=proxied` drops new inbound UDP in the ephemeral port range for
every program on the machine, as it does on any kernel this old.

The pasta in Ubuntu 24.04 (passt 0.0~git20240220) never answers a TCP
keepalive probe, so a desktop's own kernel would end every idle connection that
uses keepalive -- an idle `ssh` session after about 2 hours 11 minutes. So the
first desktop to start after boot, or after passt changes, tests whether pasta
answers one; this takes a few seconds, once, and desktops starting at the same
time wait for that one test. When pasta does not answer, or the test cannot
tell, every desktop's namespace raises its keepalive defaults
(`net.ipv4.tcp_keepalive_time` and `_intvl` to 1000000 seconds, `_probes` to
255). That keeps a program that uses the defaults, as `ssh` does; one that sets
its own keepalive timing lasts 255 of its intervals instead of 9, and one that
also sets its own probe count is not helped -- only a passt from 2024-11 or
later answers for them all. When pasta answers, the defaults stand. `hdw4s
check` says which, and reports a running desktop that should have them raised
but has not.

`ping(8)` from a desktop has two gates, and both start closed. A program may
send pings through an unprivileged ICMP socket only if its group is in
`net.ipv4.ping_group_range`, which every network namespace has its own copy of,
off in a new one. Without that, `ping` needs its `cap_net_raw` file capability,
which a container image can lose without anyone noticing: the package's
installer sets it and says nothing when that fails. `getcap /usr/bin/ping`
shows whether it is there, and reinstalling the package puts it back. So each
desktop's namespace admits the desktop's own group, and `ping` works there
either way. Then pasta carries the ping out through unprivileged ICMP sockets
of its own, as root without `CAP_NET_RAW`, so the container's own range must
include gid 0, or no ping leaves any desktop. Ubuntu's default covers every
group, but inside a container that maps only 65536 ids it cannot be applied and
the range stays off, which a container shows as `65534 65534`. When gid 0 is
missing, the first desktop to start adds it: an empty range becomes `0 0`, and
`1000 2000` becomes `0 2000`. A range is only ever widened, and admitting gid 0
grants nothing new, since what runs with it is root, which has `CAP_NET_RAW`
anyway. `hdw4s check` shows the container's range, and reports a running
desktop whose namespace does not admit its group.

Newer passt packages (Ubuntu's in 26.04, Debian's since trixie) also ship an
AppArmor profile named `pasta`, written for rootless containers, and it refuses
the way hdw4s runs pasta: pasta dies without a message and the desktop has no
network. hdw4s does not refuse to start because of it, since a later profile may
allow it, but when pasta fails with that profile in enforce mode the message
says so, and `hdw4s check` warns before anything fails. To set it aside, as
Ubuntu 24.04 does by not confining pasta at all:

    ln -s /etc/apparmor.d/usr.bin.pasta /etc/apparmor.d/disable/
    apparmor_parser -R /etc/apparmor.d/usr.bin.pasta

The link keeps it set aside across reboots and upgrades of passt.

Nothing is carried into the namespace but WebRTC. A desktop that offers it
(`HDW4S_WEBRTC=yes`, the default) is given one UDP port when it starts, taken
from the ephemeral range like any other; its streaming server puts every WebRTC
candidate on that port, and pasta forwards that port, and only that port, from
the machine into that desktop alone. Answers leave from it only as replies to
what a browser sent. Who may send is `HDW4S_MEDIA_PORTS`, as it was before
desktops had namespaces. A desktop whose port is held by anything but its own
pasta does not start, and `hdw4s check` reports one that loses it.

## REVERSE PROXY AND SECURITY

**A session performs no authentication of its own.** It is built to sit behind a
reverse proxy that has already identified the user, so that reaching the desktop
takes no second login. Anything that can open a TCP connection to a session port
gets that user's desktop.

Two things follow, and both matter:

  * `HDW4S_PROXIES` must list the proxy, and nothing else. It is the only thing
    standing between a session and everything that can route to the machine.

  * The proxy must be the only path. Terminate TLS there, authenticate there,
    and do not expose a session port by any other route.

Two things sharpen the second point.

The newest connection wins. A client that opens a desktop somebody else is using
takes it, and the identity a client presents is its own claim rather than
something the session checks. So where an unauthenticated reach at a session
port once meant a connection that was refused, it now means one that can take a
running desktop away from the person at it.

And the streaming server offers more than a desktop. hdw4s sets each of those
features at the server, by name rather than by relying on a default, and locks
them so a client cannot change them, because they share a URL prefix with the
stream and a proxy cannot separate them: file transfers are on, in both
directions, and limited to the account's `Downloads` folder; gamepads, extra
players, the command and metrics endpoints and the agent interface are off. Two
endpoints, `/api/status` and `/api/health`, answer before any authentication
runs and always will.

The remedy for all of it is the same as it has always been, and it is why
`HDW4S_PROXIES` exists; this only raises what is lost by getting it wrong.

A proxy that adds a `Content-Security-Policy` must allow both `data:` and
`blob:` in `script-src`. The streaming server's web client loads its audio
playback and microphone worklets from `data:` URLs and its decoder workers from
`blob:` URLs, and `script-src` overrides `default-src` for both. Without
`data:` the desktop has no sound in either direction while everything else
works, and the page retries the worklet for as long as it is open. Where the
policy already allows `'unsafe-inline'`, `data:` adds no new way to run injected
script. `hdw4s proxy` prints the line to adapt.

The package owns one nftables table, `inet hdw4s`. It restricts and does not
grant. A drop in this table overrides any other table's accept, so the port
block can be closed reliably. An accept in it is only advisory: if another
firewall on the machine drops the packet first, nothing here brings it back, so
opening the block to the proxy may need a rule wherever that firewall is
configured.

The rules cover the whole port block rather than the ports currently in use. A
rule written per session goes stale the moment a session moves, which is how a
firewall ends up guarding a port nothing listens on while live sessions sit
unprotected beside it.

The table also stops one desktop reaching another. A desktop is meant to be
reached through its own front door, which is where authentication happens;
before this rule existed, anything running inside one session could open a
connection straight to another session's port over loopback, with no credential
-- past the reverse proxy for a named desktop, and past every boundary there is
for an ephemeral one, whose occupant is a stranger running untrusted code. The
rule matches the *sender*: a connection to a session port is refused when it
comes from a process inside `hdw4s.slice`, which is every desktop and nothing
else. The relay that serves the sessions runs under `system.slice` and is
unaffected, as is anything an administrator runs. Nothing per session is
recorded, so there is nothing here to go stale when a slot moves.

Two exceptions, both deliberate. Connections made as `root` from inside a
session are allowed. This was added for the session's own startup check of what
its server was serving, which was made that way; that check now reads the
streaming server's own startup announcement out of the journal and opens no
connection at all, so the exception has no caller in what this package ships and
is kept only because removing a firewall rule deserves its own measurement. It
concedes little either way: the occupant of an ephemeral slot is in no
sudo-capable group and cannot become root, and on a named desktop anyone who
could would be able to flush the table outright. And the rule needs a kernel
that can match a socket by its cgroup -- 6.11 or newer inside a container.
Where that is not available, `hdw4s firewall --apply` says so on standard error
and `hdw4s firewall --check` reports `cross-reach NOT CLOSED`, unless the
backstop is built from `iptables` marks, which refuse it in the other table. There is no
port-range fallback for this one: the relay talks to the same ports the
desktops do, so a rule written by port would either close the product or close
nothing.

A desktop that needs to reach a service elsewhere goes out over the network and
authenticates like any other client.

The table is also checked periodically, not just applied once at session start.
`nft flush ruleset` removes every table on the machine, including this one, and
several common tools issue it -- `ufw reload` and `netfilter-persistent` among
them. Without a check, the table would vanish while every session carried on
serving, and nothing would say so. `hdw4s-firewall.timer` notices and puts it
back.

`hdw4s enable` refuses an account below UID 1000 unless
`HDW4S_ALLOW_SYSTEM_USER=yes` is set, since a browser-reachable desktop with no
authentication of its own is rarely what is wanted for a system account.

Each session's X server is given its own authority cookie in its runtime
directory. Without one, every account on the machine could read the session's
screen and type into it.

A session's streaming server never listens on a port. Every desktop on a
machine shares one network namespace, so a port is a name any of them could take
first and be connected to in place of the desktop it belongs to. It listens at
`/run/hdw4s/stream/<instance>/s/stream.sock` instead, in a directory made afresh
for each start that only the session's own account may create in and only it and
the relay's group, `hdw4s-relay`, may enter. An account in that group could
therefore open every desktop on the machine, so a session refuses to start as one.

## FILES

  * `/etc/hdw4s/hdw4s.conf`:
    Defaults for every session.

  * `/etc/hdw4s/<instance>.conf`:
    Settings for one session.

  * `/usr/share/hdw4s/pool-defaults.conf`:
    The package's defaults for the ephemeral pool, where they differ from a
    named desktop's. Read after `hdw4s.conf` and before the pool's own file;
    change them with `hdw4s pool set`, not here.

  * `/etc/hdw4s/lan/<instance>`:
    A named desktop's LAN grants, one per line, written by `hdw4s lan`.

  * `/run/netns/hdw4s-<instance>`, `/run/hdw4s/net/<instance>/`:
    A running desktop's network namespace, its `resolv.conf`, and a read-only
    view of its socket table that the router reads.

  * `/usr/share/hdw4s/webroot/<instance>/`:
    The page a desktop is served, rebuilt at each start, with its manifest and
    the icons drawn for **THE INSTALLED APP** (`app-icon-*.png`).

  * `/etc/hdw4s/instances`:
    Slot table mapping instances to ports. Edit with `hdw4s release`, not by
    hand while a session is running.

  * `/etc/hdw4s/<instance>.auth.cred`:
    The credential the reverse proxy has to present, encrypted to this
    machine. Created by `hdw4s auth` and by `hdw4s enable` for a session it
    creates; removed by `hdw4s noauth` and by `hdw4s release`.

  * `/etc/hdw4s/<instance>.keyring.cred`:
    The session keyring's password, encrypted to this machine. Created by
    `hdw4s keyring`, removed by `hdw4s release`.

  * `/etc/hdw4s/nftables.conf`:
    Generated ruleset. Regenerated by `hdw4s firewall --apply`.

  * `/etc/sysctl.d/60-hdw4s.conf`:
    Reserves the session port block so that the kernel never hands one of
    those ports to an outgoing connection from something else, which would
    otherwise stop a session binding, intermittently. Written by
    `hdw4s firewall --apply`.

  * `/etc/systemd/system/hdw4s@<instance>.service.d/`:
    Drop-ins written by `hdw4s enable`: the account the session runs as, the
    home directory it may write to and is ordered after, a profile directory
    outside the default, and the credentials to load. Written by the tool,
    not by hand -- `hdw4s enable` is safe to re-run and rewrites them.

  * `/etc/systemd/system/hdw4s-proxy@<instance>.socket.d/`:
    The address the front door listens on, written by `hdw4s transport`.

  * `/run/hdw4s/`:
    Everything hdw4s keeps while the machine is up: each desktop's runtime
    directory under `session/`, and beside it the sockets, stream directories,
    requests and records listed here. A reboot empties it.

  * `/run/hdw4s/shared/`:
    What every desktop binds as `/shared`: made empty at every boot, with the
    table bound onto it while `/shared` is on and a store passes. See
    **THE SHARED DROP AREA**.

  * `/run/hdw4s/ledger/<instance>`:
    A named desktop's failed runs inside the last twenty minutes, one line each,
    written by root when a run ends. Three refuse the next start; see
    **INSTANCES**. Removing it clears the refusal. `<instance>+ended` beside it
    says that the last run ended in a logout.

  * `/run/hdw4s/stream/<instance>/s/`:
    Where the session's streaming server listens. Made by
    `hdw4s-stream@<instance>.service` when the session starts, removed when it
    stops.

  * `/usr/lib/hdw4s/hdw4s.xorg.conf`:
    X server configuration for the `dummy` driver. Deliberately not
    `/etc/X11/xorg.conf`, which belongs to the machine's own display.

  * `/usr/lib/hdw4s/gnome50/`:
    What only GNOME 50 desktops use: the settings of their units, the log out
    button's GNOME Shell extension, and what a named desktop's portal needs: the
    session bus's guard, the portal backends it may use, Flatpak's sandbox
    wrapper, and the document portal's mount helper and `fusermount3` stand-in
    (see LIMITATIONS). `hdw4s-gnome50-generator`, a systemd generator,
    puts the settings in force at boot and at every `systemctl daemon-reload` where
    the installed GNOME is 49 or newer, and nowhere else. Do not copy them to `/etc`.

  * `/var/lib/hdw4s/<instance>/`:
    An isolated session's profile.

  * `/run/hdw4s/session/<instance>/`:
    Runtime directory: X authority cookie, X server log, current display, and
    the desktop's sockets. Inside the desktop the same directory is
    `/run/user/<uid>`, in a `/run/user` of the desktop's own, and that is the
    path its programs are given: Ubuntu's AppArmor profiles let confined
    programs such as Papers reach the desktop only there. The host's
    `/run/user/<uid>` is not touched.

  * `/etc/systemd/system/hdw4s@<instance>.service.d/30-runtime.conf`:
    Binds the runtime directory at `/run/user/<uid>`. Written by `hdw4s enable`
    and when the package is installed or upgraded, removed when it is
    downgraded or removed; a pool seat's is written at every boot, under
    `/run/systemd/system`. If the account's uid changes, run `hdw4s enable`
    again; until then the desktop logs that confined programs cannot open a
    window.

  * `/run/hdw4s/dconf/<instance>/`:
    The desktop's composed dconf profile: the machine's own, with hdw4s's
    databases beneath it. Inside the desktop it is `/etc/dconf/hdw4s/`,
    read-only, where confined programs may read it. `/etc/dconf/hdw4s` is
    empty outside the desktops.

  * `/run/hdw4s/proxy/<instance>.sock`:
    The filesystem socket a session is reached through, where
    `hdw4s transport` has been told to use one.

## UPDATES

A timer follows upstream daily, installing the distribution package upstream
publishes. What it downloads is checked against a sha256 -- the one recorded in
`hdw4s-update` for the release and platform the maintainer tested, otherwise the
digest GitHub publishes for that asset -- and the download is refused if neither
is available, so nothing is ever installed unchecked. It also reads the
package's own control fields back and checks its declared dependencies against
the machine before installing, rather than unpacking something that then cannot
be configured. That pins the bytes to what somebody saw; it is not a signature,
and upstream publishes none. See SECURITY.md.

GNOME 49 and newer get one of upstream's pre-releases, which carries the changes
such a GNOME needs, until upstream releases them; its tag and hashes are recorded
in `hdw4s-update`, and older GNOME keeps the release. Which of the two is read
from the installed GNOME Shell at every run, so a release upgrade or a snapshot
put back moves the machine over by itself. `SELKIES_VERSION` still wins.
Every pre-release is version 0.0.0.dev0, so one is told from another by the md5
dpkg records for its server, and its web client is kept under
`/var/lib/hdw4s/selkies/0.0.0dev0+`*md5*. `HDW4S_STOPGAP_URL`, in the updater's
environment, fetches the same files from a mirror; the hashes still decide.

A file under `/opt/selkies` that was diverted by hand with `dpkg-divert`, to
run a build of one's own, is taken over at the next install: the build is
moved under `/var/lib/hdw4s/selkies/diverted/`, the diversion removed, and
the package installed. A diversion made by another package stops the update.

It restarts only sessions nobody is connected to. A session in use keeps the
version it started with until it next stops on its own, which is when picking
up a new one costs nothing. An updater that reboots a desktop somebody is
working in, at an hour chosen by a timer, is an updater that gets switched off.

## DIAGNOSTICS

    hdw4s list                       what exists and whether it is running
    hdw4s check                      whether a desktop can be handed out at all
    hdw4s show <instance>            effective settings and their source
    hdw4s firewall --check           whether the table is loaded and what it covers
    hdw4s --version                  which version this is
    systemctl status hdw4s@<i>       includes the display and port when running
    journalctl -xeu hdw4s@<i>        session output, including the X server
    journalctl --namespace=hdw4s-<slot>
                                     an ephemeral desktop's own output

An ephemeral desktop logs into a journal of its own, not the machine's: kept in
memory only, readable by root only, and emptied when the visit ends. Starts and
stops still appear in the machine's journal (`journalctl -u
hdw4s-ephemeral@<slot>`); what happened inside the desktop does not, and is gone
once the visitor has left. Look while the desktop is running. On a machine with
a persistent journal the machine's own journal would otherwise give each slot's
reused uid a file of its own, so the next visitor could read the previous one's
output.

Printing goes to the person's own browser, as a PDF through the streaming
server's print queue, on this machine's paper size. An ephemeral desktop cannot
reach this machine's print server; a named one can, with `HDW4S_PRINTING=machine`.
What hdw4s does not close is the network: a printer on the local network that
announces itself is listed in a desktop's print dialogs, and code in a desktop
can reach it directly, as it can reach anything else on the network. Printing to
it from an ephemeral desktop goes nowhere through the dialog, but deciding who on
the network may print is the network's job, not this machine's.

`hdw4s check` asks three questions, and the first two are about the machine
rather than about any session.

The first is whether the memory limit on the desktop slice is a number this
machine can reach. A soft limit on `hdw4s.slice` is what makes one session that
overreaches go slow instead of making every other session go slow, and a limit
set at or above the machine's own total memory is never reached by anything -- so
it is not a limit, and nothing on the machine shows that. The usual cause is a
percentage: **systemd expands a percentage in a memory limit through
`sysconf(_SC_PHYS_PAGES)`, which a container cannot virtualise, while
`/proc/meminfo`, which it can, stays correct.** Inside a 16 GiB container that
made `MemoryHigh=75%` mean 46.58 GiB -- three times the container's memory, never
applied once. `free`, `top` and `/proc/meminfo` all reported 16 GiB, correctly,
throughout; the only place the disagreement was visible was in what systemd had
resolved the directive to. This product therefore computes the value from
`/proc/meminfo` and writes it as an absolute byte count at boot, and this check is
what notices if anything puts a percentage back. A limit *below* what the machine
has is not reported: it is either right or merely conservative.

The second is whether the machine can hand anybody a desktop. On a box with ephemeral
slots configured it reports a slot table that exists and cannot be read, slot
identities that were never minted, a front door with nothing bound to its port,
a slot whose socket has no listener, and any unit of the pool's that has latched
into `failed`. Each of those is a state in which an arrival is refused while
every session on the machine looks fine, because there are none: an ephemeral
pool starts a desktop when somebody knocks, so ZERO RUNNING SESSIONS IS THE
NORMAL STATE OF A HEALTHY IDLE MACHINE, and it is also what a pool that can
start nothing looks like. The count alone cannot tell them apart, which is why
the summary line says how many slot doors are listening as well as how many
sessions are running.

One state it does not see, and the omission is deliberate rather than pending: a
slot the router has already let to a visitor who never arrived is listening,
unfailed and unserviceable. Whether a slot is let is the router's own record,
not systemd's, so the answer has to come from the router.

It also reports any named desktop that has failed or is refusing to start (see
**INSTANCES**), whether or not anything else is wrong: such a desktop refuses
its owner on every visit while every running session looks fine.

The third question is asked of every session that is running now: is it
serving the incarnation token its own start published? A returning browser tab
compares its saved token against the served one to decide whether it is looking
at the desktop it had. A session serving nothing makes that comparison empty on
both sides, which reads as "unchanged" -- so the tab resumes into whichever
session now holds the slot, instead of asking.

That state is not caused by a broken session. It is caused by a session that was
already running when something below it changed: a slot started before the
publisher unit first ran, and never restarted, goes on running without it and is
reported `active` by everything that looks. A restart fixes one; the check is
what notices the next one.

It is run every fifteen minutes by `hdw4s-check.timer`, which marks
`hdw4s-check.service` failed when it finds anything, so `systemctl --failed` names
it. Run as root: the record it compares against is readable by root only, and
asked by anyone else the command reports that it could not tell rather than that
nothing was wrong.

The X server's log is kept in the session's runtime directory rather than the
home directory, so it disappears with the session instead of accumulating.

## LIMITATIONS

There is no way to configure STUN. A session starts on a single WebSocket and
opens no UDP socket until the person in it switches to WebRTC from the side
menu, which `HDW4S_WEBRTC=yes` (the default) offers. From then on the browser
must reach the machine directly; with `HDW4S_MEDIA_PORTS=proxied` the firewall
admits that only from the proxy addresses, so elsewhere the switch fails to
connect. The server runs ICE-lite and contacts no STUN server itself.

The candidates name only the address pasta copies into the namespace, the one
on the machine's default route, where a desktop outside a namespace offered every
address the machine has.

TURN is a relay of your own or none: `HDW4S_TURN_HOST` and `HDW4S_TURN_SECRET`
name one, and without them a session is pinned to a host that cannot resolve.
The secret is readable by every account with a desktop on that machine, because
the streaming server runs as that account and has to hold it to sign each
browser's credential.

A viewer joined to a shared session can switch its transport, restarting the
stream for everyone. The streaming server does not yet confine the switch to
the session's own user; `HDW4S_WEBRTC=no` locks it off.

Under 1.6 this was not true, and the reasons it mattered are worth keeping: the
server appended its own default STUN server unless one was named exactly, so a
setting could only ever add a second and never replace the first, and every
session told a third party the machine's address and when it started. TURN was
disabled outright because the server otherwise used a relay belonging to a
third party with a shared secret published in its own source, which would have
carried the desktop's video, keystrokes and clipboard.


An account gets one desktop per machine. The same account having desktops on
*different* machines, against one home directory, is a supported case and is
what `HDW4S_ISOLATION=profile` exists for.

Programs that Ubuntu confines with AppArmor -- Papers, evince, notify-send --
run, but their profiles let them read and keep settings and caches only under
the home's `.config` and `.cache`. With `HDW4S_ISOLATION=profile` those are in
the profile instead, so such a program sees the settings of the machine and of
hdw4s, never the person's own, and keeps no cache between runs. They get no
camera either: the library that brings it is outside what their profiles may load. hdw4s
changes no AppArmor policy to hide either. The session bus asks AppArmor what
each of them may do, as on any Ubuntu desktop, through the one file in
`/sys/kernel/security/apparmor` that answers such questions.

`sendmail` does not work inside a session; SMTP to `localhost` does. The two
differ because the local `sendmail` command does not talk to the mail system
over the network -- it writes into the queue directory through `postdrop` --
and `ProtectSystem=strict` makes that directory read-only. It fails with
`Read-only file system` and the message is lost, leaving only a warning in the
journal.

The mail system itself is outside the session and perfectly reachable. A
session shares the machine's network namespace, so submitting to `127.0.0.1:25`
works and is the supported route. Measured from inside a running session, as
the session's own account: the banner answers, the message is accepted, and the
local mail system relays it onward -- `status=sent`, a real delivery to the
smarthost.

So a mail client needs nothing: they all speak SMTP already. The gap affects
programs that shell out to `sendmail`, `mail`(1) among them. To close it,
install a `sendmail` that submits over SMTP rather than through the queue
directory, and let it take the name:

    apt-get install msmtp

    cat > /etc/msmtprc <<'END'
    defaults
    auth       off
    tls        off
    syslog     on

    account    local
    host       127.0.0.1
    port       25

    account default : local
    END

    dpkg-divert --divert /usr/sbin/sendmail.orig --rename --add /usr/sbin/sendmail
    ln -sfn /usr/bin/msmtp /usr/sbin/sendmail

Install `msmtp`, not `msmtp-mta`. The latter claims to *be* the machine's mail
system, and asking for it proposes removing the one already there --
`apt-get install -s msmtp-mta` answers `Remv postfix`, taking `bsd-mailx` with
it. That mail system is still wanted: it keeps the queue, the retries and the
onward relay, and none of this changes any of them, only how a message is handed
over. The diversion is what survives an upgrade of the mail system's own
package; `dpkg-divert --rename --remove /usr/sbin/sendmail` puts it back.

One property is given up. `msmtp` needs the mail system listening at the moment
of the call and reports an error when it is not, where the queue directory would
have held the message for collection later. On a machine whose mail system is a
running service that is a small trade, and a visible error is an improvement on
what it replaces, which was a silent loss.

This package is for machines with no screen. A session for an account that is
also logged in at a physical console on the same machine is not supported and
not tested. It is not prevented either, and no reason is known why it could not
work -- the conflict it would cause is the one `HDW4S_ISOLATION=profile`
addresses -- but nothing here detects it or warns about it, and two desktops
writing one account's settings corrupt them rather than reporting anything.

**GNOME 46 and GNOME 50 are the versions tested**, those of Ubuntu 24.04 and 26.04.
With both, the desktop's programs stay inside the session's control group, which is
what lets a stop of the unit end all of them. A session gives GNOME a private D-Bus,
where GNOME 46 finds no systemd user manager and starts its components itself.
GNOME 49 and newer cannot do that, so there the session runs a user manager of its
own inside its unit. The account's `user@.service` is not involved in either case.

GNOME 46 sometimes undoes a change of the window's size. The picture is then cropped,
out of date or black, often with *Your desktop is starting* over it, until the window
changes its size again or the desktop is restarted. GNOME 50 does not do this.

**Flatpak, AppImage and snap packages.** A desktop on GNOME 50, a visitor's as
well as a named one, runs the desktop portal that Flatpak applications need, with
GTK's own backend and the keyring's, never GNOME's. Through it Chrome, GTK 4 and
libadwaita programs follow the person's light or dark style. It cannot share the
screen, take input or read the clipboard: the session bus refuses its ScreenCast,
RemoteDesktop, InputCapture, Clipboard and Screenshot interfaces to every caller,
by mandatory policy from `/usr/lib/hdw4s/gnome50/dbus-session.conf`, and the
portal does not start on a bus without it. A visitor's desktop has no document
portal mount, so a file picked in a Flatpak application's dialog does not reach it
there.

Flatpak starts its sandbox through `/usr/lib/hdw4s/gnome50/hdw4s-bwrap`, because a
container's `/proc` cannot be mounted again. The sandbox gets the desktop's `/proc`,
read-only, instead of a new one, and bubblewrap does not switch off user namespaces
inside it; Flatpak's own seccomp filter still refuses them.

A file chosen in a Flatpak application's file dialog reaches it through the
document portal, a FUSE file system that the application sees at
`/run/user/<uid>/doc`. The desktop has no `/dev/fuse` and cannot mount, so a
root helper, `hdw4s-docmount.socket`, makes that one mount in the desktop's own
`/run/user`, which no other desktop and no login of the same person sees. It
takes nothing from the caller: the account, the desktop and the namespace are
read from the calling process, which must be a named desktop's own. Visitors get
no mount. Only the account itself can read the mount, not root and not other
accounts. It is detached when the portal ends, and is gone with the desktop.
Inside a desktop, `/usr/bin/fusermount3` cannot be run, and the document portal
alone finds a stand-in on its `PATH` that makes this mount and refuses every
other. The stand-in is not at that path because AppArmor confines whatever runs
there with Ubuntu's `fusermount3` profile. When fuse3 is upgraded under a running
desktop, its document portal says so, and picked files do not reach Flatpak
applications again until the desktop restarts. On a machine without FUSE (a Proxmox container needs its `fuse=1`
feature, and a restart), the desktop's journal says so once at start, and
Flatpak applications run without receiving picked files. What the person
allows an application through the portal is kept in the home,
`~/.local/share/flatpak/db`, which each machine the person is logged in to
reads once and then rewrites whole: while two of them run, the grants one makes
are lost when the other next writes. Nothing else is lost. AppImages unpack themselves into the desktop's `/tmp` instead of mounting,
since they would need FUSE in the desktop itself (`APPIMAGE_EXTRACT_AND_RUN=1`).

Snap packages do not run in any desktop: `snap-confine` needs capabilities the
unit does not grant. The Firefox and Thunderbird wrappers say so instead of
failing silently. Flatpak applications do not see the wrappers or the
environment used to isolate a session, so they may still share state between
desktops, in `~/.var/app`.

A session's capability bounding set holds `CAP_NET_RAW`, which a `ping(8)` that
carries it as a file capability needs in order to start at all (the trap below)
and which programs that open raw sockets use, and `CAP_SETUID` and
`CAP_SETGID`, which `sudo` needs (see RUNNING SOMETHING AS ROOT), and nothing
else. A `ping` without the file capability works too, through the namespace's
`ping_group_range` (see NETWORK). The bounding set grants nothing by itself: a program
still needs the capability on its own file, and marking a file needs
`CAP_SETFCAP`, which the session does not have. Tools that capture packets are
a different matter and do not work in a session at all, whatever capabilities
they carry, because `AF_PACKET` is not among the address families the unit
permits. Run those over `ssh(1)` instead, where none of these restrictions
apply. An empty bounding set was tried first and is a trap worth naming: the
distribution ships `ping` with the effective bit set, the kernel refuses to
execute a binary whose effective capabilities cannot be granted, and the result
is `Operation not permitted` from `exec` with nothing said about sockets or
capabilities.

## EXIT STATUS

  * `0`:
    The command did what it was asked to.

  * `1`:
    It failed, and said why on standard error. `hdw4s firewall --check` also
    exits 1 when the check itself was fine but what it found was not -- a
    missing table, a session outside the loaded port range, a `proxies` set
    that no longer matches the configuration. That is a result, not a fault,
    which is why the check is worth running from a timer.

  * `2`:
    The command line was wrong: an unknown command, or the wrong number of
    arguments. Nothing was changed.

## ENVIRONMENT

  * `HDW4S_ETCDIR`:
    The configuration directory, `/etc/hdw4s` by default. It exists so that
    the test suite can run against a disposable copy; changing it on a real
    machine points the tool at one set of files while the units and the
    firewall go on reading another.

  * `PYTHON`:
    The interpreter `hdw4s firewall --check` uses to read nftables' JSON
    output. Defaults to `python3`.

## SEE ALSO

`systemd.unit`(5), `systemd.exec`(5), `nft`(8), `Xorg`(1), `Xserver`(1),
`xauth`(1), `dbus-run-session`(1), `dconf`(7)
