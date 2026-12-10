"""HTTP smoke-check for a locally served source tree or docs/ package."""

import argparse
from pathlib import Path
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--base-url", default="http://127.0.0.1:8000/")
base = parser.parse_args().base_url.rstrip("/") + "/"
paths = [
    "",
    "admin.html",
    "n/",
    "n/index.html",
    "n/style.css",
    "n/app.js",
    "n/gate.mjs",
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
    "data/event.json",
    "data/guests.example.json",
    "calendar/boda.ics",
    "assets/mapa.png",
    "assets/optimized/tarjeta-frente.webp",
    "assets/optimized/tarjeta-reverso.webp",
    "assets/optimized/ilustracion.webp",
    "assets/optimized/pase-impreso.webp",
    "assets/photos/01-zeret.webp",
    "assets/photos/02-javier.webp",
    "assets/photos/03-nosotros.webp",
    "assets/photos/04-nuestra-historia.webp",
    "assets/photos/05-compromiso.webp",
    "assets/photos/06-para-siempre.webp",
]

for path in paths:
    with urlopen(base + path) as response:
        content = response.read()
        print(f"{response.status} {path or '/'} {response.headers.get_content_type()} {len(content)} bytes")
        if response.status != 200 or not content:
            raise SystemExit(f"HTTP check failed: {path or '/'}")
        if path == "admin.html" and (b"Administraci" not in content or b"login-panel" not in content):
            raise SystemExit("The administrative route did not return the login shell")
print("PASS: local HTTP assets, invitation and private admin shell")
