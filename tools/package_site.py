"""Copy only public site files into docs/ for branch-based GitHub Pages."""

from pathlib import Path
import shutil


ROOT = Path(__file__).resolve().parents[1]
PUBLISH = ROOT / "docs"
FILES = [
    "index.html",
    "data/event.json",
    "data/guests.example.json",
    "calendar/boda.ics",
    "assets/mapa.png",
    "assets/optimized/tarjeta-frente.webp",
    "assets/optimized/tarjeta-reverso.webp",
    "assets/optimized/ilustracion.webp",
    "assets/optimized/pase-impreso.webp",
    "assets/optimized/pase-demo.png",
    "css/style.css",
    "css/animations.css",
    "css/responsive.css",
    "js/app.js",
    "js/animations.js",
    "js/countdown.js",
    "js/invitations.js",
]

for relative in FILES:
    source = ROOT / relative
    if not source.is_file():
        raise SystemExit(f"Missing publication input: {relative}")
    target = PUBLISH / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, target)

(PUBLISH / ".nojekyll").touch()
print(f"Prepared {len(FILES)} static files in {PUBLISH}")
print("Original PDFs, source images, and sequential pass QR assets were excluded.")
