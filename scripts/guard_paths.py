"""Claude Code PreToolUse hook: refuses edits to secrets and model weights.

Reads the tool call JSON on stdin. Exit 2 blocks the edit and shows the message to Claude.
"""

import json
import sys
from pathlib import Path

WEIGHT_SUFFIXES = {".pt", ".pth", ".onnx", ".safetensors", ".ckpt", ".h5", ".tflite"}
# The one place a small on-device model may live: the web app serves it from there (team decision, Decision log).
SERVED_MODELS = ("web", "public", "models")


def reason(path: Path) -> str | None:
    name = path.name
    if name == ".env" or (name.startswith(".env.") and name != ".env.example"):
        return f"{name}: secrets live only in your local env, never in files Claude writes (golden rule)."
    if path.suffix in WEIGHT_SUFFIXES and not (path.suffix == ".tflite" and path.parent.parts[-3:] == SERVED_MODELS):
        return f"{name}: model weights are never written or committed from here."
    return None


def main() -> int:
    payload = json.load(sys.stdin)
    blocked = reason(Path(payload.get("tool_input", {}).get("file_path", "")))
    if blocked:
        sys.stderr.write(blocked + "\n")
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
