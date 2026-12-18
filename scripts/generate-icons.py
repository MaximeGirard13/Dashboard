"""Génère les icônes PNG de la PWA (même dessin que public/icons/favicon.svg).

Usage : python3 scripts/generate-icons.py   (nécessite Pillow)
"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
TILES = [  # (x, y, w, h, couleur) sur une grille 64x64
    (10, 10, 20, 24, "#38bdf8"),
    (34, 10, 20, 14, "#facc15"),
    (34, 28, 20, 26, "#4ade80"),
    (10, 38, 20, 16, "#a78bfa"),
]


def draw(size: int, maskable: bool) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, size, size], fill="#0b0d13")
        scale, offset = size * 0.62 / 64, size * 0.19  # zone sûre de 80 %
    else:
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=size * 14 / 64, fill="#0b0d13")
        scale, offset = size / 64, 0
    for x, y, w, h, col in TILES:
        box = [offset + x * scale, offset + y * scale, offset + (x + w) * scale, offset + (y + h) * scale]
        d.rounded_rectangle(box, radius=4 * scale, fill=col)
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    draw(192, False).save(OUT / "icon-192.png")
    draw(512, False).save(OUT / "icon-512.png")
    draw(512, True).save(OUT / "icon-maskable-512.png")
    draw(180, True).convert("RGB").save(OUT / "apple-touch-icon.png")
    print("Icônes générées dans", OUT)


if __name__ == "__main__":
    main()
