"""Extract original PDF art unchanged, then create independent web versions."""

from pathlib import Path

import fitz
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
OPTIMIZED = ASSETS / "optimized"
LOSSLESS = OPTIMIZED / "source-png"
LOSSLESS.mkdir(parents=True, exist_ok=True)

SOURCES = [
    (ASSETS / "Invitaciones_8_8x13_2_carta.pdf", {3: "tarjeta-frente", 4: "tarjeta-reverso"}),
    (ASSETS / "Pases_4x6_carta_20_por_hoja.pdf", {3: "pase-impreso"}),
]

for pdf_path, image_map in SOURCES:
    document = fitz.open(pdf_path)
    for xref, name in image_map.items():
        extracted = document.extract_image(xref)
        source_path = LOSSLESS / f"{name}.png"
        source_path.write_bytes(extracted["image"])
        with Image.open(source_path) as image:
            image.save(OPTIMIZED / f"{name}.webp", "WEBP", quality=94, method=6)
            print(f"{name}: {image.width}x{image.height}, extracted PNG={source_path.stat().st_size} B, WebP={(OPTIMIZED / f'{name}.webp').stat().st_size} B")

illustration_source = ASSETS / "ilustracion.png"
with Image.open(illustration_source) as illustration:
    illustration.save(OPTIMIZED / "ilustracion.webp", "WEBP", quality=94, method=6)
    print(f"ilustracion: {illustration.width}x{illustration.height}, source={illustration_source.stat().st_size} B, WebP={(OPTIMIZED / 'ilustracion.webp').stat().st_size} B")
