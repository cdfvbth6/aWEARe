"""The whole app on this computer, in one command: python scripts/dev.py (or double-click start.cmd on Windows).

Starts the api on :8000 and the web on :5173, installs what is missing the first time, and opens Chrome.
It asks once for the Gemini key and checks it; without one, the app says there is no connection.
The key is never read from or written to a file here. `--phone` serves HTTPS on the Wi-Fi for a phone instead.
`--key` asks for a new Gemini key (another account). `--v2` (start-v2.cmd) adds the api4.ai garment detector as a second opinion, asking once for its key too.
`--device` (start-device.cmd) runs the on-device version: no image leaves the computer or phone, the api gets only
words (the outfit, the washing, the voice). It downloads the fashion model once (about 94 MB) on first use.
Ctrl+C stops both.
"""

import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import venv
from pathlib import Path

from check import API, WEB, api_python

API_PORT = 8000
WEB_URL = "http://localhost:5173"


def say(text: str) -> None:
    sys.stdout.write(text + "\n")
    sys.stdout.flush()


def chrome() -> list[str] | None:
    """How to open Chrome here: speech recognition works in Chrome (and Edge), not in Firefox. None if missing."""
    if sys.platform == "darwin":
        return ["open", "-a", "Google Chrome"] if Path("/Applications/Google Chrome.app").exists() else None
    if os.name == "nt":
        roots = [os.environ.get(name, "") for name in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")]
        for path in [Path(root) / "Google/Chrome/Application/chrome.exe" for root in roots if root] + [
            Path(root) / "Microsoft/Edge/Application/msedge.exe" for root in roots if root
        ]:
            if path.exists():
                return [str(path)]
        return None
    found = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")
    return [found] if found else None


def open_browser() -> None:
    command = chrome()
    if command:
        subprocess.Popen([*command, WEB_URL])
    else:
        say(f"== Chrome not found: install it, then open {WEB_URL} in Chrome (Firefox has no speech recognition).")


def setup(npm: str) -> str:
    """The api's virtual env and the web's packages, only when missing."""
    if not (API / ".venv").exists():
        say("== First run: the api's Python environment (a minute or two)")
        venv.create(API / ".venv", with_pip=True)
        subprocess.run([api_python(), "-m", "pip", "install", "-q", "-r", "requirements-dev.txt"], cwd=API, check=True)
    if not (WEB / "node_modules").exists():
        say("== First run: the web's packages")
        subprocess.run([npm, "install"], cwd=WEB, check=True)
    return api_python()


def saved_key(name: str = "GEMINI_API_KEY") -> str:
    """A key setx saved, for a window opened before it (its environment is older than the key)."""
    if os.name != "nt":
        return ""
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as key:
            return str(winreg.QueryValueEx(key, name)[0]).strip()
    except OSError:
        return ""


def ask_key(env: dict[str, str], question: str, name: str = "GEMINI_API_KEY") -> None:
    """The user pastes the key into this window; on Windows it is kept in the user environment, never in the repo."""
    if not sys.stdin.isatty():
        return
    key = input(question).strip()
    if key:
        env[name] = key
        if os.name == "nt":
            subprocess.run(["setx", name, key], stdout=subprocess.DEVNULL, check=False)


def start_api(python: str, env: dict[str, str]) -> subprocess.Popen:
    say(
        "== api: Gemini"
        if env.get("GEMINI_API_KEY")
        else "== api: no Gemini key, the app will say there is no connection"
    )
    return subprocess.Popen(
        [python, "-m", "uvicorn", "main:app", "--port", str(API_PORT), "--no-access-log"], cwd=API, env=env
    )


def ai_status() -> str | None:
    """The api's own check of the key (`/api/health?ai=1`), once it answers."""
    for _ in range(20):
        try:
            with urllib.request.urlopen(f"http://localhost:{API_PORT}/api/health?ai=1", timeout=15) as response:
                return json.load(response).get("ai")
        except OSError:
            time.sleep(0.5)
    return None


def main() -> int:
    phone = "--phone" in sys.argv[1:]
    v2 = "--v2" in sys.argv[1:]
    device = "--device" in sys.argv[1:]
    new_key = "--key" in sys.argv[1:]  # another account: asks for its key and keeps it instead of the old one
    npm = shutil.which("npm")
    if not npm:
        say("Node.js is missing: install it from https://nodejs.org, then run this again.")
        return 1
    python = setup(npm)

    env = dict(os.environ)
    for name in ("GEMINI_API_KEY", "API4AI_KEY", "RAPIDAPI_KEY"):
        if not env.get(name, "").strip() and saved_key(name):
            env[name] = saved_key(name)
    if new_key or not env.get("GEMINI_API_KEY", "").strip():
        ask_key(env, "Gemini key (paste it once and press Enter): ")
    if v2:
        env["FASHION_DETECTOR"] = "api4ai"
        if not (env.get("API4AI_KEY", "").strip() or env.get("RAPIDAPI_KEY", "").strip()):
            ask_key(env, "api4.ai key from portal.api4.ai (paste it once and press Enter): ", "API4AI_KEY")
        detector = env.get("API4AI_KEY") or env.get("RAPIDAPI_KEY")
        say(
            "== Version 2: the api4.ai detector helps Gemini"
            if detector
            else "== Version 2 without an api4.ai key: as version 1"
        )
    api = start_api(python, env)
    # A key Google refuses is asked for again here, instead of failing later in the middle of the flow.
    while env.get("GEMINI_API_KEY") and (status := ai_status()) in ("invalid_key", "malformed_key", "no_key"):
        say(f"== Google refused this key ({status}). A Gemini key comes from aistudio.google.com > Get API key.")
        api.terminate()
        api.wait()
        env.pop("GEMINI_API_KEY", None)
        ask_key(env, "Paste the right key and press Enter: ")
        api = start_api(python, env)
    if env.get("GEMINI_API_KEY"):
        say(f"== Gemini check: {ai_status()}")

    web_env = dict(env)
    if device:
        web_env["VITE_VISION"] = "device"  # src/device/: the web sees on the device (App.tsx)
        say("== On-device version: images stay here, the api gets only words")
    # Strict port: another app on 5173 would otherwise be the page the browser opens.
    web = subprocess.Popen([npm, "run", "dev:phone" if phone else "dev", "--", "--strictPort"], cwd=WEB, env=web_env)
    try:
        if not phone:
            time.sleep(3)  # let Vite start first
            say(f"== Open {WEB_URL} (Chrome). Ctrl+C stops everything.")
            open_browser()
        else:
            say("== On the phone, open the Network https:// address Vite prints (accept the certificate warning).")
        while api.poll() is None and web.poll() is None:
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        for process in (api, web):
            if process.poll() is None:
                process.terminate()
    return 0


if __name__ == "__main__":
    sys.exit(main())
