#!/usr/bin/python3 -I
"""IS THE MANIFEST A BROWSER IS SERVED THE ONE HDW4S WROTE? Through the real server.

    .github/live/manifest_served.py <desktop-url> <manifest-file> [--insecure]

Fetches <desktop-url>/manifest.json the way a browser does -- through the reverse
proxy, or the pool's router, whatever stands in front -- and compares its name,
short_name and icons with <manifest-file>, the file hdw4s-webroot wrote for that
desktop (/usr/share/hdw4s/webroot/<desktop>/manifest.json). Prints one line per
field and exits 1 on any difference.

WHY THROUGH THE SERVER. Selkies 2.3 answers /manifest.json itself and puts its
ui_title over the file's name, so the file on disk can be right while every
browser reads "Desktop". Every test that read the file passed while that was
so; it was found by fetching. The proxy's /manifest.json location ("hdw4s
proxy") or hdw4s-demux (the pool) is what makes the two agree.

A plain GET of one static file: no websocket, no session is connected to or
evicted, so it may be pointed at a desktop somebody is using. --insecure skips
certificate checks, for a front door with a private certificate or one reached by
an address its certificate does not name (https://127.0.0.1:8443/ on the machine).

Its red half is a front door without the location: a 2.9 desktop behind a block
printed before it, or one whose location was removed.
"""
import json
import ssl
import sys
import urllib.request


def main(argv):
    args = [a for a in argv if a != "--insecure"]
    if len(args) != 2:
        print(__doc__.split("\n\n")[1], file=sys.stderr)
        return 2
    url = args[0].rstrip("/") + "/manifest.json"
    ctx = ssl._create_unverified_context() if "--insecure" in argv else None  # noqa: S323
    with open(args[1], encoding="utf-8") as f:
        want = json.load(f)
    req = urllib.request.Request(url, headers={"Accept": "application/manifest+json"})
    try:
        with urllib.request.urlopen(req, timeout=15, context=ctx) as r:  # noqa: S310
            got = json.loads(r.read())
    except (OSError, ValueError) as e:
        print("  FAIL %s: %s" % (url, e))
        return 1
    failed = 0
    for key in ("name", "short_name", "icons"):
        if got.get(key) == want.get(key):
            print("  ok   %s: %s" % (key, json.dumps(got.get(key), ensure_ascii=False)))
        else:
            failed += 1
            print("  FAIL %s: served %s, written %s" % (
                key, json.dumps(got.get(key), ensure_ascii=False),
                json.dumps(want.get(key), ensure_ascii=False)))
    print("%s: %s" % (url, "the manifest hdw4s wrote" if not failed else
                      "NOT the manifest hdw4s wrote -- see \"hdw4s proxy\""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
