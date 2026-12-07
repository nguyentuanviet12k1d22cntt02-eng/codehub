"""Cut the rabbit "run" sprite sheet into aligned, transparent frames for the UI.

Source (kept untouched): assets/img/rabbit-mascot/action/run/image.png, a 3x2 grid of
512px cells on a white background with numbered badges, speed lines and floor shadows.

Steps per cell:
1. Mark background-like pixels: near white, or light bluish (floor shadow, speed lines,
   dust). The rabbit's fur is warm white and its hoodie is saturated blue, so neither
   matches.
2. Flood-fill those pixels from the cell border; keep the largest remaining connected
   component (the rabbit). Badges and splashes are separate components and drop out.
3. Soften the 1px rim of the mask so edges stay anti-aliased.
4. Place every frame on a shared canvas, aligned on the feet line and the hood centre,
   so the run cycle does not jitter.

Outputs:
- frontend/public/mascots/rabbit/run/run-sheet.webp: frames side by side (FRAME_W x FRAME_H each).
- assets/img/rabbit-mascot/action/run/frames/run-<n>.png: full-resolution cut-outs for review.

Usage (from the project root): python scripts/assets/prepare_rabbit_run.py
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "assets/img/rabbit-mascot/action/run/image.png"
REVIEW_DIR = ROOT / "assets/img/rabbit-mascot/action/run/frames"
SHEET = ROOT / "frontend/public/mascots/rabbit/run/run-sheet.webp"

COLS, ROWS, CELL = 3, 2, 512
# Badges sit below the feet; cutting the cell there keeps them out entirely.
CELL_CONTENT_HEIGHT = 450
FRAME_W, FRAME_H = 200, 240
# Rows above the lowest foot pixel that may hold floor shadow, and the minimum height
# of a column that counts as a leg rather than shadow.
SHADOW_BAND = 45
SHADOW_MIN_HEIGHT = 31
HALO_PEEL = 3


def rabbit_mask(cell: np.ndarray) -> np.ndarray:
    rgb = cell.astype(np.int16)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    low = rgb.min(axis=2)
    # Thresholds tuned on the sheet: cool fur shading reaches b-r of about 15, while the
    # floor shadow and speed lines are lavender (b-r >= 20, b-g >= 14).
    near_white = low >= 249
    light_bluish = (b - r >= 20) & (b - g >= 14) & (low >= 150) & (b >= 200)
    background_like = near_white | light_bluish

    # Background = background-like pixels connected to the cell border.
    labels, _ = ndimage.label(background_like)
    border = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    background = np.isin(labels, border[border > 0])

    foreground = ~background
    labels, count = ndimage.label(foreground)
    if count == 0:
        raise ValueError("no rabbit found in cell")
    sizes = ndimage.sum(foreground, labels, range(1, count + 1))
    rabbit = labels == (int(np.argmax(sizes)) + 1)
    # Fill only small holes (specular highlights); gaps between limbs stay open.
    holes, hole_count = ndimage.label(~rabbit)
    hole_sizes = ndimage.sum(~rabbit, holes, range(1, hole_count + 1))
    small = [index + 1 for index, size in enumerate(hole_sizes) if size < 400]
    rabbit |= np.isin(holes, small)

    # Floor shadow: a thin, wide band under the feet. A vertical opening keeps the tall
    # legs and drops the parts of the band that stick out beside them.
    rows = np.where(rabbit.any(axis=1))[0]
    band_top = rows[-1] - SHADOW_BAND
    band = np.zeros_like(rabbit)
    band[band_top:] = True
    tall = ndimage.binary_opening(rabbit, structure=np.ones((SHADOW_MIN_HEIGHT, 1), bool))
    # Inside the band, light cool pixels are shadow or floor even when they sit between
    # the feet; fur there is warm (r >= b).
    floor_like = (low >= 200) & (b - r >= 4)
    before = rabbit.copy()
    rabbit &= ~band | (tall & ~floor_like)

    # Background pockets the shadow used to seal off (e.g. between the feet) now touch
    # the removed area: drop the background-like pieces that border it.
    removed = ndimage.binary_dilation(before & ~rabbit)
    pockets, _ = ndimage.label(rabbit & background_like)
    touching = np.unique(pockets[removed & (pockets > 0)])
    rabbit &= ~np.isin(pockets, touching)

    # Halo: peel light, cool pixels off the outline (warm fur edges stay).
    halo_like = (low >= 236) & (b - r >= 0)
    for _ in range(HALO_PEEL):
        rim = rabbit & ~ndimage.binary_erosion(rabbit)
        rabbit &= ~(rim & halo_like)

    labels, count = ndimage.label(rabbit)
    sizes = ndimage.sum(rabbit, labels, range(1, count + 1))
    return labels == (int(np.argmax(sizes)) + 1)


def cut_cell(sheet: Image.Image, col: int, row: int) -> Image.Image:
    box = (col * CELL, row * CELL, (col + 1) * CELL, row * CELL + CELL_CONTENT_HEIGHT)
    cell = np.array(sheet.crop(box))
    mask = rabbit_mask(cell)
    alpha = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
    # Keep the solid interior fully opaque; only the rim gets the soft falloff.
    alpha_arr = np.where(ndimage.binary_erosion(mask, iterations=2), 255, np.array(alpha))
    rgba = np.dstack([cell, alpha_arr.astype(np.uint8)])
    return Image.fromarray(rgba, "RGBA")


def anchor(frame: Image.Image) -> tuple[float, int]:
    """Horizontal centre of the hood (blue pixels in the upper half) and the feet line."""
    arr = np.array(frame)
    alpha = arr[..., 3] > 128
    rows = np.where(alpha.any(axis=1))[0]
    top, bottom = rows[0], rows[-1]
    rgb = arr[..., :3].astype(np.int16)
    blue = alpha & (rgb[..., 2] - rgb[..., 0] > 80)
    upper = blue[: top + (bottom - top) // 2]
    xs = np.where(upper.any(axis=0))[0]
    centre = (xs[0] + xs[-1]) / 2 if len(xs) else frame.width / 2
    return centre, int(bottom)


def main() -> None:
    sheet = Image.open(SOURCE).convert("RGB")
    frames = [cut_cell(sheet, col, row) for row in range(ROWS) for col in range(COLS)]

    REVIEW_DIR.mkdir(parents=True, exist_ok=True)
    for index, frame in enumerate(frames, start=1):
        frame.save(REVIEW_DIR / f"run-{index}.png")

    anchors = [anchor(frame) for frame in frames]
    # Shared canvas in source pixels: hood centre at 45% width, feet a little above the bottom.
    boxes = [frame.getbbox() for frame in frames]
    span_left = max(cx - box[0] for (cx, _), box in zip(anchors, boxes))
    span_right = max(box[2] - cx for (cx, _), box in zip(anchors, boxes))
    span_up = max(feet - box[1] for (_, feet), box in zip(anchors, boxes))
    margin = 6
    canvas_w = int(span_left + span_right) + margin * 2
    canvas_h = int(span_up) + margin * 2
    scale = min(FRAME_W / canvas_w, FRAME_H / canvas_h)

    out = Image.new("RGBA", (FRAME_W * len(frames), FRAME_H), (0, 0, 0, 0))
    for index, (frame, (cx, feet)) in enumerate(zip(frames, anchors)):
        canvas = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
        canvas.alpha_composite(frame, (int(round(margin + span_left - cx)), int(margin + span_up - feet)))
        size = (round(canvas_w * scale), round(canvas_h * scale))
        resized = canvas.resize(size, Image.LANCZOS)
        # Bottom-centre inside the frame slot so feet share one baseline.
        x = index * FRAME_W + (FRAME_W - size[0]) // 2
        out.alpha_composite(resized, (x, FRAME_H - size[1]))

    SHEET.parent.mkdir(parents=True, exist_ok=True)
    out.save(SHEET, "WEBP", quality=92, method=6)
    print(f"{len(frames)} frames -> {SHEET.relative_to(ROOT)} ({SHEET.stat().st_size // 1024} KB), canvas {canvas_w}x{canvas_h}, scale {scale:.3f}")


if __name__ == "__main__":
    main()
