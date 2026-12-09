"""Decode the approved location QR and compare it with the event Maps URL."""

from pathlib import Path

import cv2


ROOT = Path(__file__).resolve().parents[1]
EXPECTED = "https://maps.app.goo.gl/6LgXZxjmRDWWbkSc6?g_st=aw"
IMAGE = ROOT / "assets" / "mapa.png"

image = cv2.imread(str(IMAGE))
if image is None:
    raise SystemExit(f"Could not read QR image: {IMAGE}")

height, width = image.shape[:2]
if width != height:
    raise SystemExit(f"QR source is not square: {width}x{height}")

decoded, points, _ = cv2.QRCodeDetector().detectAndDecode(image)
if not decoded:
    raise SystemExit("No decodable QR was found in assets/mapa.png")
if decoded != EXPECTED:
    raise SystemExit(f"QR destination does not match event Maps URL: {decoded}")

print(f"PASS: decoded {width}x{height} QR -> {decoded}")
