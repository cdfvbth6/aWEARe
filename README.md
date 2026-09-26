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

Another account's key: `start.cmd --key` (or `python scripts/dev.py --key`) asks for it and keeps it instead.
On Vercel: project a-wea-re-api, Settings, Environment Variables, change `GEMINI_API_KEY`, then Redeploy.

On a phone: every way (Vercel, the same Wi-Fi, a tunnel from the laptop, an icon, other hosts) is in [PHONE.md](PHONE.md).

## Deploying (read before you push)
Only `main` goes to Vercel, and the free plan allows 100 deployments a day for the whole team. Try your changes
on your computer (`start.cmd` or `python scripts/dev.py`), push branches as often as you like (they never
deploy), and merge to `main` in batches. Never click Redeploy again and again.

## Version 2: api4.ai helps Gemini tell the clothes apart
Double-click `start-v2.cmd` (Mac or Linux: `python3 scripts/dev.py --v2`). A garment detector (api4.ai Fashion)
looks at the photo first and tells Gemini what it found and where; Gemini still decides. The first time it asks
for the api4.ai key:
1. Sign up at https://portal.api4.ai (no card needed) and copy your API key there.
2. Paste it into the window when it asks, and press Enter. It is kept on your computer, never in the repo.
With a RapidAPI key instead (https://rapidapi.com/api4ai-api4ai-default/api/fashion4, free Basic plan):
`setx RAPIDAPI_KEY "your key"` in PowerShell, then start `start-v2.cmd` again. Without either key, version 2
works exactly like version 1. Only our own test photos: api4.ai is one more company that sees them.
