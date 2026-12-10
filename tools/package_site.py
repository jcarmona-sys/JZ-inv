"""Copy the invitation and safe administrative shell into the Pages package."""

from pathlib import Path
import shutil


ROOT = Path(__file__).resolve().parents[1]
PUBLISH = ROOT / "docs"
FILES = [
    "index.html",
    "admin.html",
    "n/index.html",
    "n/style.css",
    "n/app.js",
    "n/gate.mjs",
    "data/event.json",
    "data/guests.example.json",
    "data/plantilla-invitados.csv",
    "calendar/boda.ics",
    "assets/mapa.png",
    "assets/photos/01-zeret.webp",
    "assets/photos/02-javier.webp",
    "assets/photos/03-nosotros.webp",
    "assets/photos/04-nuestra-historia.webp",
    "assets/photos/05-compromiso.webp",
    "assets/photos/06-para-siempre.webp",
    "assets/optimized/tarjeta-frente.webp",
    "assets/optimized/tarjeta-reverso.webp",
    "assets/optimized/ilustracion.webp",
    "assets/optimized/pase-impreso.webp",
    "css/style.css",
    "css/tokens.css",
    "css/animations.css",
    "css/responsive.css",
    "js/app.js",
    "js/animations.js",
    "js/countdown.js",
    "js/invitations.js",
    "js/admin.js",
    "js/supabase-config.js",
    "css/admin.css",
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
print("Original PDFs, unlicensed audio, and the temporary source folder are excluded; only the six approved optimized photos are packaged.")
