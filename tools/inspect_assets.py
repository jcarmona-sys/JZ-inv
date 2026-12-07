from pathlib import Path

import cv2
import fitz
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"

for path in sorted(ASSETS.iterdir()):
    if not path.is_file():
        continue
    try:
        with Image.open(path) as image:
            print(f"IMAGE {path.name}: {image.format} {image.width}x{image.height} {path.stat().st_size} bytes")
    except Exception:
        pass

for path in sorted(ASSETS.glob("*.pdf")):
    document = fitz.open(path)
    print(f"PDF {path.name}: {len(document)} pages")
    for page_number, page in enumerate(document, start=1):
        images = page.get_images(full=True)
        print(f"  page {page_number}: {page.rect.width:.0f}x{page.rect.height:.0f} pt; images={len(images)}")
        for item in images:
            xref = item[0]
            extracted = document.extract_image(xref)
            print(f"    xref={xref}: {extracted['width']}x{extracted['height']} {extracted['ext']} {len(extracted['image'])} bytes")

detector = cv2.QRCodeDetector()
for path in (ASSETS / "mapa.png", ASSETS / "optimized" / "pase-demo.png"):
    image = cv2.imread(str(path))
    content, points, _ = detector.detectAndDecode(image)
    print(f"QR {path.name}: {content or 'no decodificado'}; detected={points is not None}")

pass_values = []
for path in sorted(ASSETS.glob("pase-*.png")):
    image = cv2.imread(str(path))
    content, points, _ = detector.detectAndDecode(image)
    if content and points is not None:
        pass_values.append(content)
print(f"Existing sequential pass QR files: {len(pass_values)} decoded, {len(set(pass_values))} unique")
if pass_values:
    print(f"  range: {pass_values[0]} .. {pass_values[-1]}; retained as source assets, not used to authorize visits")
