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
path = ASSETS / "mapa.png"
image = cv2.imread(str(path))
content, points, _ = detector.detectAndDecode(image)
print(f"Location QR {path.name}: {content or 'no decodificado'}; detected={points is not None}")
if not content or points is None:
    raise SystemExit("The event location QR could not be verified")
