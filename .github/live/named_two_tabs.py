#!/usr/bin/env python3
"""Two tabs on a NAMED desktop: the second Connect must EVICT the first.

Ruled by the owner 2026-12-11, after both behaviours were measured under Selkies
2.3.0: sharing is OFF. With it on, a page from another tab joins beside the
first with full input, and receives the clipboard and the audio even while
hidden -- so a device left open somewhere keeps all of that, unseen. With it
off, a new Connect cuts the old page off: the server sends it KILL ("Superseded
by new client"), the client does not reconnect, and the gate shows its "opened
somewhere else" card there.

History, because the expectation inverted twice. Under 2.0 a second tab took the
desktop silently (reported 2026-09-22; the gate now asks first). From 2.1 a
second tab joined instead (sharing on). This test pins the third state.

WHERE IT RUNS. The workstation, never inside a desktop container: the containers
are on the isolated guest network and cannot reach the proxy, and that fails as
a timeout indistinguishable from a broken vhost.

IT REFUSES A DESKTOP IN USE. Connecting to a desktop somebody is using evicts
them -- that is the behaviour under test. So it reads the session's clients on
the machine first and stops, without opening anything, unless there are none.
Point it at a test desktop.

THE VERDICT COMES FROM THE MACHINE. Opening tab 2 backgrounds tab 1, and a
background tab's frame counter stops whether it was evicted or merely
throttled, so no page-side counter can decide. The count of connections on the
session's stream socket can, and tab 1 is then brought to the front, where a
throttled tab resumes and an evicted one stays behind its card.

Nothing about a particular estate is written here; this file ships publicly.
It fails closed without these:

  HDW4S_LIVE_URL       the desktop's URL through the reverse proxy
  HDW4S_LIVE_INSTANCE  the hdw4s instance name behind it
  HDW4S_LIVE_SSH       ssh destination of the machine running it (root: the
                       socket count reads every process's sockets)

Exit: 0 pass, 1 fail, 2 precondition (refused, or the setup never streamed).
"""
import json
import os
import shlex
import subprocess
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import browser   # noqa: E402
import wsprobe   # noqa: E402

URL = os.environ.get("HDW4S_LIVE_URL", "")
INSTANCE = os.environ.get("HDW4S_LIVE_INSTANCE", "")
SESSION_HOST = os.environ.get("HDW4S_LIVE_SSH", "")
PORT = int(os.environ.get("HDW4S_LIVE_CDP_PORT", "9391"))


def on_host(cmd):
    return subprocess.run(
        ["ssh", "-o", "ConnectTimeout=8", SESSION_HOST, cmd],
        capture_output=True, text=True, stdin=subprocess.DEVNULL).stdout


def clients():
    """Connections accepted on the session's stream socket, or None if unreadable.

    The socket path is read from the running server's own argv rather than
    derived: a 2.0-era version of this test counted a TCP port the session no
    longer listens on and would have read 0 forever. Counted from the HOST's
    view -- inside the session's network namespace the accepted socket carries
    no path -- and only for the server's own pid, because the process also holds
    its D-Bus, audio and X connections (9 with no client at all).
    """
    i = shlex.quote(INSTANCE)
    out = on_host(
        "p=$(pgrep -f -u %s '^/opt/selkies/bin/selkies' | head -1); "
        "[ -n \"$p\" ] || exit 3; "
        "s=$(tr '\\0' '\\n' </proc/$p/cmdline | sed -n 's/^--unix-socket=//p'); "
        "[ -n \"$s\" ] || exit 4; "
        "echo n=$(ss -Hxp state established | "
        "awk -v s=\"$s\" -v p=\"pid=$p,\" '$4==s && index($0,p)' | wc -l)" % i)
    for line in out.splitlines():
        if line.startswith("n="):
            return int(line[2:])
    return None


class Tab:
    """A second tab inside the running Chrome: same profile and cookie jar,
    which is what a person's second tab is."""

    def __init__(self, port, url):
        req = urllib.request.Request(
            "http://127.0.0.1:%d/json/new?about:blank" % port, method="PUT")
        t = json.loads(urllib.request.urlopen(req, timeout=10).read())
        self.id = t["id"]
        _, _, rest = t["webSocketDebuggerUrl"].partition("://")
        hostport, _, path = rest.partition("/")
        self.sock, self._rest = wsprobe.connect("http://" + hostport,
                                                path="/" + path)
        self.sock.settimeout(30)
        self._frames = wsprobe.frames(self.sock, self._rest)
        self._id = 0
        self.call("Page.enable")
        self.call("Page.navigate", {"url": url})

    def call(self, method, params=None, timeout=30):
        self._id += 1
        want = self._id
        wsprobe.send(self.sock, json.dumps(
            {"id": want, "method": method, "params": params or {}}))
        end = time.time() + timeout
        while time.time() < end:
            try:
                text = next(self._frames)
            except (StopIteration, OSError):
                return None
            if text is None:
                continue
            try:
                msg = json.loads(text)
            except ValueError:
                continue
            if msg.get("id") == want:
                return msg.get("result")
        return None

    def eval(self, expr, timeout=30):
        r = self.call("Runtime.evaluate", {"expression": expr,
                                           "returnByValue": True}, timeout)
        try:
            return r["result"].get("value")
        except (TypeError, KeyError, AttributeError):
            return None


GATE_UP = ("(()=>{var g=document.getElementById('hdw4s-gate');"
           "return !!g && getComputedStyle(g).display!=='none'})()")
GATE_TEXT = ("(()=>{var g=document.getElementById('hdw4s-gate');"
             "return g ? g.innerText : ''})()")
CLICK_GO = ("(()=>{var b=document.getElementById('hdw4s-go');"
            "if(!b) return false; b.click(); return true})()")
STREAMING = ("(()=>{var v=document.querySelector('video');"
             "var q=v&&v.getVideoPlaybackQuality?v.getVideoPlaybackQuality()"
             ".totalVideoFrames:0;return Math.max(q||0,"
             "window.videoChunksReceived||0)})()")


def wait(cond, seconds, gap=1.0):
    end = time.time() + seconds
    while time.time() < end:
        if cond():
            return True
        time.sleep(gap)
    return cond()


def main():
    missing = [n for n, v in (("HDW4S_LIVE_URL", URL),
                              ("HDW4S_LIVE_INSTANCE", INSTANCE),
                              ("HDW4S_LIVE_SSH", SESSION_HOST)) if not v]
    if missing:
        print("PRECONDITION: set %s -- see the header. This test evicts whoever "
              "is on the desktop it is pointed at, so it will not guess one."
              % ", ".join(missing))
        return 2
    before = clients()
    if before is None:
        print("PRECONDITION: cannot read the clients of %r on %s (no server, "
              "or no stream socket in its argv)" % (INSTANCE, SESSION_HOST))
        return 2
    if before != 0:
        print("REFUSED: %d client(s) on %r already. Connecting would evict "
              "them. Nothing was opened." % (before, INSTANCE))
        return 2

    fails = []

    def check(name, good, detail=""):
        print("  %s  %s%s" % ("ok  " if good else "FAIL", name,
                              (" -- " + detail) if detail and not good else ""))
        if not good:
            fails.append(name)

    browser.kill_strays()
    b = browser.Browser(PORT, "named-two-tabs")
    b.start()
    try:
        if not b.open(URL, timeout=120):
            print("PRECONDITION: the browser never answered")
            return 2
        if not wait(lambda: b.eval(GATE_UP) is True, 30):
            print("PRECONDITION: tab 1 never showed the gate")
            return 2
        b.eval(CLICK_GO)
        if not wait(lambda: (b.eval(STREAMING) or 0) > 0, 60):
            print("PRECONDITION: tab 1 never streamed after Connect")
            return 2
        check("tab 1 streams, one client", clients() == 1, "clients=%s" % clients())

        t2 = Tab(PORT, URL)
        wait(lambda: t2.eval(GATE_UP) is True, 30)
        check("tab 2 is held at the gate", t2.eval(GATE_UP) is True)
        check("and opens no connection before Connect", clients() == 1,
              "clients=%s" % clients())

        t2.eval(CLICK_GO)
        streamed = wait(lambda: (t2.eval(STREAMING) or 0) > 0, 60)
        check("tab 2 streams after Connect", streamed)
        time.sleep(3)
        n = clients()
        check("tab 2's Connect leaves ONE client (tab 1 evicted, not joined)",
              n == 1, "clients=%s -- 2 means the second tab JOINED: sharing "
              "is on" % n)
        check("tab 1 shows the gate's card",
              wait(lambda: b.eval(GATE_UP) is True, 15),
              "tab 1 shows no card")
        text = b.eval(GATE_TEXT) or ""
        check("which says it was opened somewhere else",
              "somewhere else" in text, repr(text[:120]))

        # The deciding step: a throttled background tab resumes when shown, an
        # evicted one stays behind its card and does not reconnect.
        b.call("Page.bringToFront")
        time.sleep(20)
        n = clients()
        check("tab 1, shown again for 20 s, has NOT reconnected", n == 1,
              "clients=%s" % n)
        check("and still shows its card", b.eval(GATE_UP) is True)
    finally:
        b.stop()

    left = None
    if wait(lambda: clients() == 0, 15):
        left = 0
    print("  (after the browser stopped: clients=%s)" % (
        left if left is not None else clients()))
    if fails:
        print("\nFAIL: %d check(s): %s" % (len(fails), "; ".join(fails)))
        return 1
    print("\nPASS: a second Connect evicts the first page, which stays down.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
