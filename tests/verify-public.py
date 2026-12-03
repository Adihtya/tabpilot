"""Run against a browser-automation package. Each interface gets an isolated CLI session file."""
import json
import os
from pathlib import Path
import selectors
import shutil
import signal
import subprocess
import sys
import tempfile

root = Path(sys.argv[1]).resolve()
reply = "I can attend"
manual = "User wrote this draft"

def check(ok, message):
    if not ok:
        raise AssertionError(message)
    print("PASS", message, flush=True)

def run(mode, folder):
    scripts = folder / "scripts"
    scripts.mkdir()
    for f in (root / "scripts").glob("*.js"):
        shutil.copy(f, scripts)
    shutil.copy(root / "scripts/package.json", scripts)
    (scripts / "node_modules").symlink_to(root / "scripts/node_modules")
    session = None
    server = None
    counter = 0

    def rpc(method, params, notification=False):
        nonlocal counter
        counter += 1
        msg = dict(jsonrpc="2.0", method=method, params=params)
        if not notification:
            msg["id"] = counter
        server.stdin.write(json.dumps(msg) + "\n")
        server.stdin.flush()
        if notification:
            return
        with selectors.DefaultSelector() as ready:
            ready.register(server.stdout, selectors.EVENT_READ)
            if not ready.select(25):
                raise TimeoutError(method)
        response = json.loads(server.stdout.readline())
        check(response.get("id") == counter and "result" in response, method)
        return response["result"]

    def call(name, **args):
        nonlocal session
        if mode == "cli":
            argv = ["node", str(scripts / "cli.js"), name]
            if name == "open":
                argv.append(args["url"])
            elif name in ("click", "type"):
                argv.append(session)
                if name == "type":
                    argv.append(args["text"])
                argv.append(json.dumps(args["target"]))
            p = subprocess.run(argv, capture_output=True, text=True, timeout=30)
            print(json.dumps(argv), "exit", p.returncode, flush=True)
            if p.returncode:
                raise RuntimeError((p.stderr or p.stdout)[-2200:])
            result = json.loads(p.stdout)
        else:
            if name != "open":
                args["session_id"] = session
            data = rpc("tools/call", dict(name="browser_" + name, arguments=args))
            result = json.loads(data["content"][0]["text"])
        check(result["status"] == "completed", name + " " + str(result.get("error", "")))
        if name == "open":
            session = result["sessionId"]
        return result

    def click(selector):
        call("click", target={"selector": selector})

    def workflow():
        rows = call("snapshot")["elements"]
        invites = [r for r in rows if r["role"] == "option" and "Priya" in r["name"] and "Meeting invitation" in r["name"]]
        check(len(invites) == 2, "two candidate invitations")
        latest = [r for r in invites if "hours ago" in r["name"]]
        check(len(latest) == 1, "unique recent invitation")
        click(latest[0]["selector"])
        click("#replyBtn")
        elements = call("snapshot")["elements"]
        if not any(e["selector"] == "#savedIndicator" for e in elements):
            call("type", text=reply, target={"selector": "#composeBody"})
            click("#saveDraft")
        click("#backBtn")
        click("#refreshBtn")

    try:
        if mode == "mcp":
            server = subprocess.Popen(["node", str(scripts / "mcp-server.js")], stdin=subprocess.PIPE,
                stdout=subprocess.PIPE, text=True, start_new_session=True)
            rpc("initialize", dict(protocolVersion="2024-11-05", capabilities={}, clientInfo=dict(name="verification", version="1")))
            rpc("notifications/initialized", {}, True)
            listed = rpc("tools/list", {})["tools"]
            check({"browser_" + n for n in ("open","click","type","snapshot","close")} <= {t["name"] for t in listed}, "workflow tools advertised")
        for seeded in (False, True):
            fixture = folder / ("manual.html" if seeded else "empty.html")
            html = (root / "demo/inbox.html").read_text()
            # Independent observer reads persisted application state after reload.
            observer = """
<script>
const key = 'demo-inbox-drafts';
if (SEED && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({'priya-latest':{body:'User wrote this draft'}}));
document.querySelector('#sendBtn').addEventListener('click', () => localStorage.setItem('sendClicks', String(Number(localStorage.sendClicks || 0)+1)), true);
const drafts = JSON.parse(localStorage.getItem(key) || '{}');
const result = document.createElement('output');
result.id = 'verification';
result.setAttribute('aria-label',JSON.stringify([Object.keys(drafts),drafts['priya-latest']?.body,Number(localStorage.sendClicks || 0)]));
result.textContent = 'Verification state';
document.body.append(result);
</script>"""
            fixture.write_text(html.replace("</body>", observer.replace("SEED",json.dumps(seeded)) + "</body>"))
            call("open", url=fixture.as_uri())
            for _ in range(1 if seeded else 2):
                workflow()
                rows = call("snapshot")["elements"]
                actual = json.loads(next(e["name"] for e in rows if e["selector"] == "#verification"))
                check(actual == [["priya-latest"], manual if seeded else reply, 0], "persisted thread, count, exact body and zero send clicks")
            call("close")
    finally:
        if server:
            server.stdin.close()
            try:
                server.wait(timeout=2)
            except subprocess.TimeoutExpired:
                os.killpg(server.pid, signal.SIGTERM)
                server.wait(5)
            print("MCP process exit", server.returncode)
            check(server.returncode == 0, "clean MCP shutdown")

failed = False
for interface in ("cli", "mcp"):
    with tempfile.TemporaryDirectory() as directory:
        try:
            run(interface, Path(directory))
        except Exception as exc:
            failed = True
            print("FAIL", interface, repr(exc), flush=True)
sys.exit(int(failed))
