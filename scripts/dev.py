"""The whole app on this computer, in one command: python scripts/dev.py (or double-click start.cmd on Windows).

Starts the api on :8000 and the web on :5173, installs what is missing the first time, and opens the browser.
With GEMINI_API_KEY in this computer's environment the api uses Gemini; without it, MOCK=1 (the fixtures).
The key is never read from or written to a file here. `--phone` serves HTTPS on the Wi-Fi for a phone instead.
Ctrl+C stops both.
"""

import os
import shutil
import subprocess
import sys
import time
import venv
import webbrowser

from check import API, WEB, api_python

API_PORT = 8000
WEB_URL = "http://localhost:5173"


def say(text: str) -> None:
    sys.stdout.write(text + "\n")
    sys.stdout.flush()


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


def main() -> int:
    phone = "--phone" in sys.argv[1:]
    npm = shutil.which("npm")
    if not npm:
        say("Node.js is missing: install it from https://nodejs.org, then run this again.")
        return 1
    python = setup(npm)

    env = dict(os.environ)
    if not env.get("GEMINI_API_KEY", "").strip() and "MOCK" not in env and sys.stdin.isatty():
        key = input("Gemini key (paste it once and press Enter, or just Enter for sample answers): ").strip()
        if key:
            env["GEMINI_API_KEY"] = key
            if os.name == "nt":  # kept in this computer's user environment for the next runs, never in the repo
                subprocess.run(["setx", "GEMINI_API_KEY", key], stdout=subprocess.DEVNULL, check=False)
    if "MOCK" not in env:
        env["MOCK"] = "0" if env.get("GEMINI_API_KEY", "").strip() else "1"
    say(
        "== api: Gemini (GEMINI_API_KEY found)"
        if env["MOCK"] == "0"
        else "== api: MOCK=1, sample answers (set GEMINI_API_KEY for the real model, see README)"
    )

    api = subprocess.Popen(
        [python, "-m", "uvicorn", "main:app", "--port", str(API_PORT), "--no-access-log"], cwd=API, env=env
    )
    # Strict port: another app on 5173 would otherwise be the page the browser opens.
    web = subprocess.Popen([npm, "run", "dev:phone" if phone else "dev", "--", "--strictPort"], cwd=WEB)
    try:
        if not phone:
            time.sleep(3)  # let Vite start first
            say(f"== Open {WEB_URL} (Chrome). Ctrl+C stops everything.")
            webbrowser.open(WEB_URL)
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
