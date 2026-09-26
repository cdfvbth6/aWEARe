"""Turns the text rules from CLAUDE.md into failures.

Usage:
  python scripts/check_file.py PATH...   check these files
  python scripts/check_file.py --all     check every tracked file
  python scripts/check_file.py --hook    Claude Code PostToolUse hook: reads the tool call JSON on stdin
Exit code: 0 clean, 1 violations (2 in hook mode, which shows the message to Claude).
"""

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHECKED_SUFFIXES = {".md", ".ts", ".tsx", ".py", ".json", ".css", ".html"}
SKIPPED = ("web/src/api/schema.ts", "web/package-lock.json")  # generated

EM_DASH = "\u2014"
DOUBLE_HYPHEN = re.compile(r"(?<!-)--(?!-)")
INLINE_CODE = re.compile(r"`[^`]*`")
GREEK = re.compile(r"[Ͱ-Ͽἀ-῿]")
STRING_LITERAL = re.compile(r"""(['"`])(?:\\.|(?!\1).)*?\1""")
# "dry clean" is a care instruction (care-label symbols), not a claim that an item is clean.
CLEAN_CLAIM = re.compile(r"\bκαθαρ|(?<!dry )\bclean\b", re.IGNORECASE)
CLEAN_CLAIM_SCOPE = ("web/src/i18n/", "api/tests/samples/", "api/ai/prompts/")


def check(rel: str, text: str) -> list[str]:
    problems: list[str] = []
    in_fence = False
    for n, line in enumerate(text.splitlines(), start=1):
        where = f"{rel}:{n}"
        if EM_DASH in line:
            problems.append(f"{where}: em dash; use a colon, comma or period")

        if rel.endswith(".md"):
            if line.lstrip().startswith("```"):
                in_fence = not in_fence
                continue
            prose = INLINE_CODE.sub("", line).replace("<!--", "").replace("-->", "")
            if not in_fence and DOUBLE_HYPHEN.search(prose):
                problems.append(f"{where}: double hyphen in text; use a colon, comma or period")

        is_web_source = rel.startswith("web/src/") and rel.endswith((".ts", ".tsx"))
        if is_web_source and not rel.startswith("web/src/i18n/") and ".test." not in rel:
            code = "" if line.lstrip().startswith(("*", "/*")) else line.split("//")[0]
            if any(GREEK.search(m.group(0)) for m in STRING_LITERAL.finditer(code)):
                problems.append(f"{where}: Greek string outside web/src/i18n/; add it to the i18n messages")

        if rel.startswith(CLEAN_CLAIM_SCOPE) and CLEAN_CLAIM.search(line):
            problems.append(f'{where}: never claim an item is clean; say "δεν βλέπω λεκέ" / "no stain visible"')
    return problems


def to_path(raw: str) -> Path:
    # Git Bash on Windows spells C:\x as /c/x.
    if sys.platform == "win32" and re.match(r"^/[a-zA-Z]/", raw):
        raw = f"{raw[1]}:{raw[2:]}"
    return Path(raw)


def check_path(path: Path) -> list[str]:
    try:
        rel = path.resolve().relative_to(ROOT).as_posix()
    except ValueError:
        return []  # outside the repo
    if path.suffix not in CHECKED_SUFFIXES or rel in SKIPPED or not path.is_file():
        return []
    return check(rel, path.read_text(encoding="utf-8", errors="replace"))


def main() -> int:
    args = sys.argv[1:]
    hook = args == ["--hook"]
    if hook:
        payload = json.load(sys.stdin)
        paths = [to_path(payload.get("tool_input", {}).get("file_path", ""))]
    elif args == ["--all"]:
        tracked = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True)
        paths = [ROOT / p for p in tracked.stdout.splitlines()]
    else:
        paths = [to_path(a) for a in args]

    problems = [p for path in paths for p in check_path(path)]
    if problems:
        sys.stderr.write("\n".join(problems) + "\n")
        return 2 if hook else 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
