"""Builds the accuracy test set of the experiment in README.md, with the truth for every image.

Real garment photos (CC0 Clothing dataset, 10 classes) three to a 1920 by 1080 frame, as the app films them. On some
garments a stain (coffee, wine, grease, ink; small, medium, large) or a hole is painted at a known place. Writes to
--out: scenes/ (the analysis frames), live/ (the live view's 640 px frames), closeups/ (stain pointing close-ups with
the app's numbered grid), labels/ (care labels printed in words) and manifest.json (the truth). Seeded: the same
photos give the same images, byte for byte, and the same truth.
For the on-device version (web/src/device/), which finds garments by how they differ from the surface: flatlay/,
the same scenes with each garment cut out of its photo's own background onto the surface, as clothes lie on a bed,
the same flaws at the same places (a hole shows that surface); and closeups_plain/, the close-ups without the grid.

Any Python 3.10+ with Pillow and numpy (not the api's):
  python ml/eval_scenes/build.py --photos ../eval/photos --out ../eval/set
The photos are downloaded into --photos the first time.
"""

import argparse
import colorsys
import json
import random
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

# The CC0 Clothing dataset (small), pinned to the commit the first run used; its test split, first 8 photos per class.
DATASET = "alexeygrigorev/clothing-dataset-small"
DATASET_COMMIT = "11961516512414bf9f6c150a832cfd21b54a6b54"
PHOTOS_PER_CLASS = 8
CLASSES = ["dress", "hat", "longsleeve", "outwear", "pants", "shirt", "shoes", "shorts", "skirt", "t-shirt"]
FLAWABLE = {"dress", "longsleeve", "outwear", "pants", "shirt", "shorts", "skirt", "t-shirt"}

FRAME_W, FRAME_H = 1920, 1080
SURFACE = (176, 166, 150)
SLOT_W, SLOT_H = 600, 760
SLOT_X = [30 + i * (SLOT_W + 45) for i in range(3)]
FRAME_QUALITY = 85  # JPEG_QUALITY in web/src/camera/config.ts
LIVE_EDGE, LIVE_QUALITY = 640, 70  # LIVE_LONG_EDGE, LIVE_JPEG_QUALITY
GRID = 5  # STAIN_GRID
LABEL_FONT = "C:/Windows/Fonts/arialbd.ttf"  # Arial Bold; another font gives other label images

# Multiply colour, strength, darker rim, edge blur divisor.
STAINS = {
    "coffee": ((95, 58, 28), 0.75, True, 14),
    "wine": ((120, 25, 60), 0.70, True, 14),
    "grease": ((80, 78, 72), 0.75, False, 8),
    "ink": ((35, 45, 125), 0.85, False, 20),
}
SIZES = {"small": 26, "medium": 46, "large": 76}  # stain diameter in px of the 1920 frame
HOLE_SIZES = [18, 24, 30, 34]
# The mean change of colour where a flaw is painted, below which it is too faint to count (0 to 255).
MIN_CONTRAST = 35
MAX_FLAWS_PER_PHOTO = 2

LABELS = [
    (["100% COTTON", "MACHINE WASH 30°C", "DO NOT BLEACH", "TUMBLE DRY LOW", "IRON LOW", "DO NOT DRY CLEAN"],
     ["machine_wash", "no_bleach", "tumble_dry_low", "iron_low", "do_not_dry_clean"], 30),
    (["80% WOOL 20% NYLON", "HAND WASH 30°C", "DO NOT BLEACH", "DO NOT TUMBLE DRY", "DRY FLAT", "IRON LOW"],
     ["hand_wash", "no_bleach", "do_not_tumble_dry", "dry_flat", "iron_low"], 30),
    (["100% POLYESTER", "MACHINE WASH 40°C", "DO NOT BLEACH", "LINE DRY", "DO NOT IRON"],
     ["machine_wash", "no_bleach", "line_dry", "do_not_iron"], 40),
    (["100% SILK", "DO NOT WASH", "DRY CLEAN ONLY", "DO NOT BLEACH", "DO NOT TUMBLE DRY", "IRON LOW"],
     ["do_not_wash", "dry_clean", "no_bleach", "do_not_tumble_dry", "iron_low"], None),
    (["100% COTTON", "MACHINE WASH 60°C", "BLEACH ALLOWED", "TUMBLE DRY NORMAL", "IRON HIGH"],
     ["machine_wash", "bleach_ok", "tumble_dry_normal", "iron_high"], 60),
    (["98% COTTON 2% ELASTANE", "WASH INSIDE OUT", "MACHINE WASH 30°C", "DO NOT BLEACH", "IRON MEDIUM",
      "DO NOT DRY CLEAN"],
     ["machine_wash", "no_bleach", "iron_medium", "do_not_dry_clean"], 30),
]


def fetch(photos: Path) -> None:
    """Downloads the photos, named class-1.jpg to class-8.jpg in the dataset's order, unless they are there."""
    photos.mkdir(parents=True, exist_ok=True)
    for cls in CLASSES:
        if len(list(photos.glob(f"{cls}-[0-9]*.jpg"))) >= PHOTOS_PER_CLASS:
            continue
        listing = f"https://api.github.com/repos/{DATASET}/contents/test/{cls}?ref={DATASET_COMMIT}"
        with urllib.request.urlopen(listing) as response:
            items = json.load(response)
        names = [i["name"] for i in items[:PHOTOS_PER_CLASS] if i["name"].endswith(".jpg")]
        for n, name in enumerate(names, start=1):
            url = f"https://raw.githubusercontent.com/{DATASET}/{DATASET_COMMIT}/test/{cls}/{name}"
            urllib.request.urlretrieve(url, photos / f"{cls}-{n}.jpg")


def photo_stats(photo: Image.Image) -> dict:
    """Background colour (median of the border), and the centre patch's median colour and evenness."""
    arr = np.asarray(photo, dtype=np.float32)
    h, w = arr.shape[:2]
    border = np.concatenate(
        [arr[:6].reshape(-1, 3), arr[-6:].reshape(-1, 3), arr[:, :6].reshape(-1, 3), arr[:, -6:].reshape(-1, 3)]
    )
    centre = arr[int(h * 0.35) : int(h * 0.65), int(w * 0.35) : int(w * 0.65)].reshape(-1, 3)
    luma = centre @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    return {
        "background": np.median(border, axis=0).tolist(),
        "surface": np.median(np.array(corners(arr)), axis=0).tolist(),
        "centre": np.median(centre, axis=0).tolist(),
        "evenness": float(luma.std()),
    }


def colour_family(rgb: list[float]) -> str:
    """The contract's colour family of an RGB colour, by hue, saturation and value. Approximate: warm light fools it."""
    h, s, v = colorsys.rgb_to_hsv(*(c / 255 for c in rgb))
    h *= 360
    if v < 0.18:
        return "black"
    if s < 0.12:
        return "white" if v > 0.82 else "black" if v < 0.3 else "grey"
    if s < 0.28 and v > 0.65 and 20 <= h < 60:
        return "beige"
    if 15 <= h < 45:
        return "brown" if v < 0.55 else "orange" if s > 0.5 else "beige"
    if 45 <= h < 70:
        return "yellow" if v > 0.5 else "brown"
    if 70 <= h < 170:
        return "green"
    if 170 <= h < 255:
        return "navy" if v < 0.4 else "blue"
    if 255 <= h < 290:
        return "purple"
    if 290 <= h < 345:
        return "pink" if v > 0.6 else "purple"
    return "red" if s > 0.45 and v > 0.35 else "pink" if v > 0.7 else "brown"


def blob_mask(size: int, rng: random.Random, blobs: int, blur: float, rim: bool) -> Image.Image:
    """An irregular blot (0 to 255 opacity) on a canvas three times its size, darker at the rim for a dried drop."""
    pad = size
    mask = Image.new("L", (size + 2 * pad, size + 2 * pad), 0)
    draw = ImageDraw.Draw(mask)
    centre = size / 2 + pad
    for _ in range(blobs):
        r = rng.uniform(0.25, 0.5) * size
        dx, dy = rng.uniform(-0.25, 0.25) * size, rng.uniform(-0.25, 0.25) * size
        draw.ellipse((centre + dx - r, centre + dy - r, centre + dx + r, centre + dy + r), fill=160)
    body = mask.filter(ImageFilter.GaussianBlur(blur))
    arr = np.asarray(body, dtype=np.float32)
    if rim:
        edge = np.asarray(body.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.GaussianBlur(1.5)), dtype=np.float32)
        arr = arr + 1.6 * edge
    return Image.fromarray(np.clip(arr, 0, 230).astype(np.uint8))


def paint_stain(
    frame: Image.Image, x: int, y: int, kind: str, size: int, rng: random.Random
) -> tuple[list[int], float]:
    """Multiplies the stain's colour into the fabric under the blot, so the texture shows through. Returns its box
    and how visible it is."""
    colour, strength, rim, softness = STAINS[kind]
    mask = blob_mask(size, rng, blobs=5 if kind == "ink" else 9, blur=size / softness, rim=rim)
    tint = np.array(colour, dtype=np.float32) / 255.0
    return blend(
        frame, x, y, mask, lambda fabric, alpha: fabric * (1 - alpha * strength) + fabric * tint * alpha * strength
    )


def paint_hole(
    frame: Image.Image, x: int, y: int, size: int, background: list[float], rng: random.Random
) -> tuple[list[int], float]:
    """A hole: the surface under the garment shows through, with a darker frayed rim."""
    mask = blob_mask(size, rng, blobs=6, blur=1.2, rim=False)
    hole = (np.asarray(mask, dtype=np.float32) > 60).astype(np.float32)
    grown = Image.fromarray((hole * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
    ring = np.clip(np.asarray(grown, dtype=np.float32) / 255 - hole, 0, 1)
    noise = np.random.default_rng(rng.randrange(1 << 30)).normal(0, 6, hole.shape + (3,))
    under = np.array(background, dtype=np.float32) * 0.8 + noise  # the surface, in the garment's shade

    def apply(fabric: np.ndarray, _alpha: np.ndarray) -> np.ndarray:
        out = fabric * (1 - 0.45 * ring[..., None])
        return out * (1 - hole[..., None]) + under * hole[..., None]

    return blend(frame, x, y, Image.fromarray((np.maximum(hole, ring) * 255).astype(np.uint8)), apply)


def blend(frame: Image.Image, x: int, y: int, mask: Image.Image, paint) -> tuple[list[int], float]:
    """Paints through `mask` centred at (x, y). Returns the painted box and its contrast: the mean change of colour
    in the mask's core."""
    left, top = x - mask.width // 2, y - mask.height // 2
    region = frame.crop((left, top, left + mask.width, top + mask.height))
    alpha = (np.asarray(mask, dtype=np.float32) / 255.0)[..., None]
    before = np.asarray(region, dtype=np.float32)
    out = np.clip(paint(before, alpha), 0, 255)
    frame.paste(Image.fromarray(out.astype(np.uint8)), (left, top))
    ys, xs = np.nonzero(np.asarray(mask) > 40)
    core = np.asarray(mask) > 100
    contrast = float(np.abs(out - before)[core].mean()) if core.any() else 0.0
    return [int(left + xs.min()), int(top + ys.min()), int(left + xs.max()), int(top + ys.max())], contrast


def corners(arr: np.ndarray, side: int = 14) -> list[np.ndarray]:
    """The median colour of each corner: the surface around the garment, which rarely reaches a corner."""
    return [
        np.median(arr[ys, xs].reshape(-1, 3), axis=0)
        for ys in (slice(0, side), slice(-side, None))
        for xs in (slice(0, side), slice(-side, None))
    ]


def border_colours(arr: np.ndarray, side: int = 10, pieces: int = 8) -> list[np.ndarray]:
    """The median colour of every stretch of the border, where the surface shows between and around garments."""
    strips = [arr[:side], arr[-side:], arr[:, :side].transpose(1, 0, 2), arr[:, -side:].transpose(1, 0, 2)]
    out = []
    for strip in strips:
        length = strip.shape[1]
        for i in range(pieces):
            piece = strip[:, i * length // pieces : (i + 1) * length // pieces].reshape(-1, 3)
            out.append(np.median(piece, axis=0))
    return out


def garment_mask(photo: Image.Image, width: int = 120, step: float = 4.0) -> np.ndarray:
    """Where the garment is: the surface grows in from the border to every neighbour of nearly the same colour (a
    magic wand), and the rest is the garment. Worked out on a small copy, returned at the photo's size."""
    small = photo.resize((width, max(1, round(photo.height * width / photo.width))), Image.BILINEAR)
    arr = np.asarray(small.filter(ImageFilter.GaussianBlur(1)), dtype=np.float32)
    h, w = arr.shape[:2]
    surface = np.zeros((h, w), dtype=bool)
    surface[0, :] = surface[-1, :] = surface[:, 0] = surface[:, -1] = True
    down = np.abs(arr[1:] - arr[:-1]).max(axis=2) < step  # (y, x) and (y + 1, x) nearly the same colour
    right = np.abs(arr[:, 1:] - arr[:, :-1]).max(axis=2) < step
    while True:
        grown = surface.copy()
        grown[1:] |= surface[:-1] & down
        grown[:-1] |= surface[1:] & down
        grown[:, 1:] |= surface[:, :-1] & right
        grown[:, :-1] |= surface[:, 1:] & right
        if (grown == surface).all():
            break
        surface = grown
    garment = Image.fromarray((~surface * 255).astype(np.uint8)).resize(photo.size, Image.NEAREST)
    return np.asarray(garment) > 0


def stainable(stats: dict) -> bool:
    """A garment a painted stain can be seen on: no busy print, and not so dark that a stain disappears into it,
    as it would for a sighted person."""
    luma = 0.299 * stats["centre"][0] + 0.587 * stats["centre"][1] + 0.114 * stats["centre"][2]
    return stats["evenness"] < 30 and luma > 80


def place(photo: Image.Image, stats: dict, size: int, rng: random.Random) -> tuple[int, int] | None:
    """A point well inside the garment (never its surface), on even fabric, for a flaw of this size."""
    arr = np.asarray(photo, dtype=np.float32)
    h, w = arr.shape[:2]
    inside = stats["mask"]
    surfaces = stats["borders"]
    r = max(6, size // 2)
    for _ in range(300):
        px, py = int(w * rng.uniform(0.2, 0.8)), int(h * rng.uniform(0.2, 0.78))
        box = (slice(max(0, py - r - 6), py + r + 6), slice(max(0, px - r - 6), px + r + 6))
        if not inside[box].all():  # the flaw and a margin around it lie on the garment
            continue
        patch = arr[max(0, py - r) : py + r, max(0, px - r) : px + r].reshape(-1, 3)
        median = np.median(patch, axis=0)
        away = min(np.linalg.norm(median - surface) for surface in surfaces)
        luma = patch @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
        if away > 30 and luma.std() < 22:
            return px, py
    return None


def with_grid(image: Image.Image) -> Image.Image:
    """The app's numbered grid (web/src/camera/grid.ts), drawn as ai/eval_stain_closeup.with_grid draws it."""
    image = image.copy()
    width, height = image.size
    draw = ImageDraw.Draw(image)
    line = max(1, round(min(width, height) / 400))
    for colour, line_width in (((0, 0, 0), line * 3), ((255, 255, 255), line)):
        for i in range(1, GRID):
            draw.line([(i * width / GRID, 0), (i * width / GRID, height)], fill=colour, width=line_width)
            draw.line([(0, i * height / GRID), (width, i * height / GRID)], fill=colour, width=line_width)
    size = max(10, round(min(width, height) / (GRID * 5)))
    font = ImageFont.load_default(size=size)
    for cell in range(1, GRID * GRID + 1):
        col, row = (cell - 1) % GRID, (cell - 1) // GRID
        xy = (col * width / GRID + size / 3, row * height / GRID + size / 3)
        draw.text(xy, str(cell), font=font, fill=(255, 255, 255), stroke_width=max(2, size // 5), stroke_fill=(0, 0, 0))
    return image


def closeup(
    frame: Image.Image, centre: tuple[int, int], rng: random.Random, box: list[int] | None
) -> tuple[Image.Image, dict | None]:
    """A phone held a hand's width above the garment: a 16:9 crop around the spot, the stain rarely in the middle.
    Without the grid, which the caller draws for the api version."""
    cw, ch = 480, 270
    cx = centre[0] + int(rng.uniform(-0.3, 0.3) * cw)
    cy = centre[1] + int(rng.uniform(-0.3, 0.3) * ch)
    left = min(max(0, cx - cw // 2), FRAME_W - cw)
    top = min(max(0, cy - ch // 2), FRAME_H - ch)
    crop = frame.crop((left, top, left + cw, top + ch)).resize((1920, 1080), Image.LANCZOS)
    truth = None
    if box:
        x0, y0, x1, y1 = box
        truth = {"x": max(0.0, (x0 - left) / cw), "y": max(0.0, (y0 - top) / ch)}
        truth["w"] = min(1.0, (x1 - left) / cw) - truth["x"]
        truth["h"] = min(1.0, (y1 - top) / ch) - truth["y"]
    return crop, truth


def label_image(lines: list[str], rng: random.Random) -> Image.Image:
    """A care label printed in words, photographed on fabric: slightly turned and soft."""
    font = ImageFont.truetype(LABEL_FONT, 34)
    label = Image.new("RGB", (620, 90 + 58 * len(lines)), (246, 244, 238))
    draw = ImageDraw.Draw(label)
    for i, text in enumerate(lines):
        draw.text((40, 45 + 58 * i), text, font=font, fill=(25, 25, 30))
    label = label.rotate(rng.uniform(-6, 6), expand=True, fillcolor=(60, 70, 95))
    photo = Image.new("RGB", (1280, 960), (60, 70, 95))
    photo.paste(label, ((1280 - label.width) // 2, (960 - label.height) // 2))
    return photo.filter(ImageFilter.GaussianBlur(0.8))


def build(photos_dir: Path, out: Path) -> None:
    rng = random.Random(2026)
    for folder in ("scenes", "live", "closeups", "labels", "flatlay", "closeups_plain"):
        (out / folder).mkdir(parents=True, exist_ok=True)
    photos = []
    for cls in CLASSES:
        for path in sorted(photos_dir.glob(f"{cls}-[0-9]*.jpg")):
            image = Image.open(path).convert("RGB")
            image.thumbnail((SLOT_W, SLOT_H))
            stats = photo_stats(image)
            stats["mask"] = garment_mask(image)  # worked out once per photo
            stats["borders"] = border_colours(np.asarray(image, dtype=np.float32))
            photos.append({"name": path.stem, "label": cls, "image": image, "stats": stats})
    pool: list[dict] = []

    def draw_photo() -> dict:
        if not pool:
            pool.extend(rng.sample(photos, len(photos)))
        return pool.pop()

    plans = [("stain", kind, size) for size in SIZES for kind in STAINS]  # 12: every kind at every size
    plans += [
        ("stain", kind, size) for size, kind in zip(["small", "medium", "large"] * 2, rng.sample(list(STAINS) * 2, 6))
    ]
    plans += [("hole", None, size) for size in HOLE_SIZES + HOLE_SIZES[:2]]  # 6
    plans += [("clean", None, None)] * 12
    rng.shuffle(plans)

    scenes, closeups = [], []
    flaws_on: dict[str, int] = {}  # a photo carries at most MAX_FLAWS_PER_PHOTO flaws, so no garment dominates
    for index, (kind, stain_kind, size) in enumerate(plans):
        tries = 0
        while True:
            tries += 1
            chosen = [draw_photo() for _ in range(3)]
            if len({c["name"] for c in chosen}) < 3:
                continue
            frame = Image.new("RGB", (FRAME_W, FRAME_H), SURFACE)
            flat = Image.new("RGB", (FRAME_W, FRAME_H), SURFACE)
            slots = []
            for slot, photo in enumerate(chosen):
                image = photo["image"]
                x = SLOT_X[slot] + (SLOT_W - image.width) // 2
                y = (FRAME_H - image.height) // 2
                frame.paste(image, (x, y))
                flat.paste(image, (x, y), Image.fromarray((photo["stats"]["mask"] * 255).astype(np.uint8)))
                slots.append({
                    "photo": photo["name"], "label": photo["label"], "box": [x, y, image.width, image.height],
                    "pixel_family": colour_family(photo["stats"]["centre"]),
                    "plain": photo["stats"]["evenness"] < 20, "flaw": None,
                })
            if kind == "clean":
                break
            diameter = SIZES[size] if kind == "stain" else size
            spots = [
                (i, place(chosen[i]["image"], chosen[i]["stats"], diameter, rng))
                for i in rng.sample(range(3), 3)
                if chosen[i]["label"] in FLAWABLE
                and flaws_on.get(chosen[i]["name"], 0) < MAX_FLAWS_PER_PHOTO
                and (kind == "hole" or stainable(chosen[i]["stats"]))
            ]
            spots = [(i, spot) for i, spot in spots if spot]
            if not spots:
                continue
            slot, (px, py) = spots[0]
            x, y = slots[slot]["box"][:2]
            centre = (x + px, y + py)
            before = rng.getstate()  # the flat lay gets the same blot: painted again from the same random state
            if kind == "stain":
                box, contrast = paint_stain(frame, *centre, stain_kind, SIZES[size], rng)
                flaw = {"kind": "stain", "type": stain_kind, "size": size}
            else:
                box, contrast = paint_hole(frame, *centre, size, chosen[slot]["stats"]["surface"], rng)
                flaw = {"kind": "hole", "size": size}
            # Only flaws a sighted person sees at a glance: a faint grease mark on navy would test nothing.
            if contrast >= MIN_CONTRAST or tries > 400:
                after = rng.getstate()
                rng.setstate(before)
                if kind == "stain":
                    paint_stain(flat, *centre, stain_kind, SIZES[size], rng)
                else:
                    paint_hole(flat, *centre, size, list(SURFACE), rng)
                rng.setstate(after)
                slots[slot]["flaw"] = {**flaw, "centre": centre, "box": box, "contrast": round(contrast, 1)}
                flaws_on[chosen[slot]["name"]] = flaws_on.get(chosen[slot]["name"], 0) + 1
                break
        scene_id = f"s{index:02d}"
        frame.save(out / "scenes" / f"{scene_id}.jpg", quality=FRAME_QUALITY)
        flat.save(out / "flatlay" / f"{scene_id}.jpg", quality=FRAME_QUALITY)
        live = frame.copy()
        live.thumbnail((LIVE_EDGE, LIVE_EDGE))
        live.save(out / "live" / f"{scene_id}.jpg", quality=LIVE_QUALITY)
        scenes.append({"id": scene_id, "slots": slots})

        flawed = next((s for s in slots if s["flaw"] and s["flaw"]["kind"] == "stain"), None)
        clean_spot = None
        if kind == "clean" and sum(1 for c in closeups if not c["stained"]) < 8:
            for slot, photo in enumerate(chosen):
                spot = place(photo["image"], photo["stats"], 40, rng) if photo["label"] in FLAWABLE else None
                if spot:
                    clean_spot = (slot, (slots[slot]["box"][0] + spot[0], slots[slot]["box"][1] + spot[1]))
                    break
        if flawed or clean_spot:
            slot = slots.index(flawed) if flawed else clean_spot[0]
            centre = tuple(flawed["flaw"]["centre"]) if flawed else clean_spot[1]
            image, truth = closeup(frame, centre, rng, flawed["flaw"]["box"] if flawed else None)
            closeup_id = f"c{len(closeups):02d}"
            with_grid(image).save(out / "closeups" / f"{closeup_id}.jpg", quality=FRAME_QUALITY)
            image.save(out / "closeups_plain" / f"{closeup_id}.jpg", quality=FRAME_QUALITY)
            closeups.append({
                "id": closeup_id, "scene": scene_id, "slot": slot, "label": slots[slot]["label"],
                "stained": bool(flawed), "box": truth,
                "type": flawed["flaw"]["type"] if flawed else None,
                "size": flawed["flaw"]["size"] if flawed else None,
            })

    labels = []
    for i, (lines, symbols, temp) in enumerate(LABELS):
        label_image(lines, rng).save(out / "labels" / f"l{i}.jpg", quality=FRAME_QUALITY)
        labels.append({"id": f"l{i}", "lines": lines, "symbols": symbols, "temp": temp})

    manifest = {"scenes": scenes, "closeups": closeups, "labels": labels}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    flaws = [s["flaw"] for sc in scenes for s in sc["slots"] if s["flaw"]]
    print(  # noqa: T201  command-line report, not a log
        f"{len(scenes)} scenes, {sum(f['kind'] == 'stain' for f in flaws)} stains, "
        f"{sum(f['kind'] == 'hole' for f in flaws)} holes, {len(closeups)} close-ups "
        f"({sum(c['stained'] for c in closeups)} stained), {len(labels)} care labels"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--photos", type=Path, required=True, help="the dataset photos; downloaded here if missing")
    parser.add_argument("--out", type=Path, required=True, help="where the test set goes (outside the repo)")
    args = parser.parse_args()
    fetch(args.photos)
    build(args.photos, args.out)


if __name__ == "__main__":
    main()
