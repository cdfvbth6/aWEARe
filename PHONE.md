# aWEARe on a phone

The app is a web page: any Android phone with Chrome runs it, nothing to install. Camera and microphone only
work over HTTPS, so every way below gives the phone an `https://` address. Use Chrome (Firefox has no speech
recognition). The first tap asks for the camera and the microphone: choose Allow.

## Which way for the pitch
1. Vercel (way 1) as the main one.
2. A tunnel from the laptop (way 3) as the backup, with the phone's hotspot if the venue's Wi-Fi is bad.
3. The same Wi-Fi (way 2) as a last resort.

## Pitch checklist
- Each photo: one top and one bottom (trousers or jeans), flat on a plain surface, a hand's width apart, the
  whole of both in view. The app expects exactly that and asks the model again otherwise.
- Good light from above, no strong lamp reflection; hold the phone level about 60 cm above and wait for "hold it
  steady there, recording".
- Quiet moment for each answer: tap, speak, stop. Press and hold for commands ("repeat", "restart").
- Open the page once before the pitch (the voice files and the hand model load), and allow camera and microphone.
- Check `https://aweare.vercel.app/api/health?ai=1` says `"ai":"ok"` a few minutes before.

## The pitch's clothes (checked by `api/tests/test_pitch_wardrobe.py`)
- Photo 1: a plain white t-shirt with a clear stain on the chest (coffee or red wine, the size of a palm), and
  smooth plain beige chinos.
- Photo 2: a plain light blue cotton shirt, well creased (scrunch it up beforehand), and plain bright green
  trousers.
- Occasion "coffee with friends". Whatever the model proposes, the outfit is the shirt ("iron it before you wear
  it") with the chinos: the stained t-shirt gives way to the shirt, and the green trousers clash with the blue.
- Lay each photo on a plain, darker surface (the white t-shirt must stand out), top on the left, trousers on the
  right, in daylight or white light (warm bulbs turn white into cream).

## 1. Vercel (the internet, nothing on the laptop)
- Open https://aweare.vercel.app in Chrome on the phone.
- Only what is pushed to `main` is there, and the free plan allows 100 deployments a day (see README).
- The Gemini key is the one in Vercel: a-wea-re-api, Settings, Environment Variables, `GEMINI_API_KEY`.
  Changing it needs a Redeploy.

## 2. The same Wi-Fi as the laptop (no internet needed for the page itself)
1. On the laptop, in the aWEARe folder: `start.cmd --phone` (Mac or Linux: `python3 scripts/dev.py --phone`).
2. The window prints a `Network: https://192.168.x.x:5173/` address. Open exactly that on the phone.
3. Chrome warns about the certificate (it is made on the laptop): Advanced, then Proceed.
4. If Windows asks whether Node.js may use the network, allow Private networks.

The phone and the laptop must be on the same network. Many venues keep devices apart on their Wi-Fi: then
turn on the phone's hotspot and connect the laptop to it, and use the address the window prints then.

## 3. A tunnel from the laptop (any network, a real HTTPS address, no warning)
Cloudflare's free quick tunnel gives the laptop's app an address like `https://word-word-word.trycloudflare.com`.
No account is needed.
1. Once: install it, in PowerShell: `winget install Cloudflare.cloudflared` (then open a new window).
2. Start the app on the laptop: `start.cmd`.
3. In a second window: `cloudflared tunnel --url http://localhost:5173`
4. It prints the `https://…trycloudflare.com` address after a few seconds: open it on the phone.

The page and the api both go through it (the api is behind the same address), with the laptop's Gemini key. The
address changes every time the tunnel starts, and the laptop must stay on with both windows open.

## 4. An icon on the home screen
From any of the ways above, in Chrome on the phone: the menu (three dots), then Add to Home screen. It opens
the same page from an icon. The address must still be reachable (Vercel, or the laptop running).

## 5. Other hosts instead of Vercel
The web part is plain files (`cd web && npm run build`, the `web/dist` folder) and the api is a FastAPI app
(`api/`, `pip install -r requirements.txt`, `uvicorn main:app`). So it can run elsewhere, for example Netlify or
Cloudflare Pages for the web, and Render, Railway or Fly.io for the api. Two things to set there: the api's
`GEMINI_API_KEY`, and either a `/api` proxy from the web host to the api (as `web/vercel.json` does) or the web's
address in the api's `ALLOWED_ORIGINS`.

## 6. A real Android app (after the hackathon)
The roadmap's Step 3 wraps the same web app with Capacitor into an Android app (an APK installed by USB, or the
Play Store later). Not for the pitch: it needs Android Studio, the api's full address instead of `/api`, and a
native speech recognition plugin, since the WebView inside an app has no speech recognition like Chrome's.
