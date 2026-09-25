"""One command for "is this done?": python scripts/check.py

Runs ruff, pytest, tsc, vitest and the text rules. Every step runs; exit code is non zero if any failed.
"""

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API, WEB = ROOT / "api", ROOT / "web"


def api_python() -> str:
    for venv_python in (API / ".venv" / "Scripts" / "python.exe", API / ".venv" / "bin" / "python"):
        if venv_python.exists():
            return str(venv_python)
    return sys.executable


def main() -> int:
    python = api_python()
    npm = shutil.which("npm") or "npm"
    steps = [
        ("ruff", [python, "-m", "ruff", "check", "."], API),
        ("pytest", [python, "-m", "pytest", "-q", "-p", "no:warnings"], API),
        ("tsc", [npm, "run", "typecheck", "--silent"], WEB),
        ("vitest", [npm, "test", "--silent"], WEB),
        ("text rules", [sys.executable, str(ROOT / "scripts" / "check_file.py"), "--all"], ROOT),
    ]
    failed = []
    for name, command, cwd in steps:
        sys.stdout.write(f"\n== {name}\n")
        sys.stdout.flush()
        if subprocess.run(command, cwd=cwd).returncode != 0:
            failed.append(name)

    sys.stdout.write(f"\nFAILED: {', '.join(failed)}\n" if failed else "\nAll checks passed.\n")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
