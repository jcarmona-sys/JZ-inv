"""Create exactly one synthetic, non-authorizing test pass and QR."""

import argparse
import json
import secrets
from pathlib import Path

import qrcode


ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--base-url", default="https://jcarmona-sys.github.io/JZ-inv/")
args = parser.parse_args()

token = secrets.token_urlsafe(24)
base_url = args.base_url.rstrip("/") + "/"
qr_value = f"{base_url}?i={token}"

data_dir = ROOT / "data"
qr_dir = ROOT / "assets" / "optimized"
data_dir.mkdir(exist_ok=True)
qr_dir.mkdir(parents=True, exist_ok=True)

record = {
    "schemaVersion": 1,
    "testOnly": True,
    "notice": "Registro sintético de demostración. No autoriza el acceso al evento.",
    "guests": [
        {
            "id": token,
            "folio": "DEMO-001",
            "name": "Invitada de prueba",
            "seats": 1,
            "invitationType": "digital",
            "status": "active",
        }
    ],
}
(data_dir / "guests.example.json").write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
qrcode.make(qr_value, box_size=10, border=4).save(qr_dir / "pase-demo.png")
print(f"Generated one synthetic pass for {qr_value}")
