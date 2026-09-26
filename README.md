# aWEARe

Voice-first AI stylist for blind and visually impaired people. Built at Open Hackathon Athens.

See [CLAUDE.md](CLAUDE.md) for the plan, rules and roadmap.

## Run it on your computer
1. Once: install [Python 3.11+](https://www.python.org/downloads/) and [Node.js](https://nodejs.org).
2. Windows: double-click `start.cmd`. Mac or Linux: `python3 scripts/dev.py`.
3. Chrome opens http://localhost:5173 (allow the camera and the microphone). Ctrl+C in the window stops it.

The first run installs everything (a few minutes) and asks once for the Gemini key: paste it. Without a key the app says there is no connection.
For the real model, put your own Gemini key in your computer's environment once, never in a file of the repo:
- Windows (PowerShell): `setx GEMINI_API_KEY "your key"`, then open a new window.
- Mac or Linux: add `export GEMINI_API_KEY="your key"` to `~/.zshrc` or `~/.bashrc`.

On a phone: `python scripts/dev.py --phone`, then open the `https://` Network address it prints, on the same Wi-Fi.

## Deploying (read before you push)
Only `main` goes to Vercel, and the free plan allows 100 deployments a day for the whole team. Try your changes
on your computer (`start.cmd` or `python scripts/dev.py`), push branches as often as you like (they never
deploy), and merge to `main` in batches. Never click Redeploy again and again.

