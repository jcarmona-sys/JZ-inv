"""HTTP smoke-check for a locally served source tree or docs/ package."""

import argparse
import json
from pathlib import Path
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parents[1]
registry = json.loads((ROOT / "data/guests.example.json").read_text(encoding="utf-8"))
demo_id = registry["guests"][0]["id"]
parser = argparse.ArgumentParser()
parser.add_argument("--base-url", default="http://127.0.0.1:8000/")
base = parser.parse_args().base_url.rstrip("/") + "/"
paths = [
    "",
    f"?i={demo_id}",
    "admin.html",
    "css/style.css",
    "css/animations.css",
    "css/responsive.css",
    "js/app.js",
    "js/qr.js",
    "js/animations.js",
    "js/countdown.js",
    "js/invitations.js",
    "js/admin.js",
    "js/supabase-config.js",
    "js/vendor/qrcode-generator.js",
    "css/admin.css",
    "data/event.json",
    "data/guests.example.json",
    "calendar/boda.ics",
    "assets/mapa.png",
    "assets/optimized/tarjeta-frente.webp",
    "assets/optimized/tarjeta-reverso.webp",
    "assets/optimized/ilustracion.webp",
    "assets/optimized/pase-impreso.webp",
    "assets/optimized/pase-demo.png",
]

for path in paths:
    with urlopen(base + path) as response:
        content = response.read()
        print(f"{response.status} {path or '/'} {response.headers.get_content_type()} {len(content)} bytes")
        if response.status != 200 or not content:
            raise SystemExit(f"HTTP check failed: {path or '/'}")
        if path.startswith("?") and b"Zeret &amp; Javier" not in content and b"Zeret & Javier" not in content:
            raise SystemExit("The invitation route did not return the page")
        if path == "admin.html" and (b"Administraci" not in content or b"login-panel" not in content):
            raise SystemExit("The administrative route did not return the login shell")
print("PASS: local HTTP assets, invitation and private admin shell")
