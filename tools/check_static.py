"""Dependency-free structural checks for the static invitation."""

import json
import re
from html.parser import HTMLParser
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
errors = []


class LocalReferences(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.references = []
        self.ids = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if "id" in attributes:
            self.ids.append(attributes["id"])
        for name in ("src", "href"):
            value = attributes.get(name)
            if value and not value.startswith(("https://", "http://", "mailto:", "#", "data:")):
                self.references.append(value.split("#", 1)[0].split("?", 1)[0])


for page in ("index.html", "admin.html"):
    parser = LocalReferences()
    html = (ROOT / page).read_text(encoding="utf-8")
    parser.feed(html)
    if len(parser.ids) != len(set(parser.ids)):
        errors.append(f"{page} contains duplicate id attributes")
    for reference in parser.references:
        if not reference:
            continue
        path = ROOT / reference
        if not path.exists():
            errors.append(f"Missing local reference in {page}: {reference}")

for stylesheet in (ROOT / "css").glob("*.css"):
    content = stylesheet.read_text(encoding="utf-8")
    if content.count("{") != content.count("}"):
        errors.append(f"Unbalanced CSS braces: {stylesheet.relative_to(ROOT)}")

event = json.loads((ROOT / "data/event.json").read_text(encoding="utf-8"))
required_event_fields = {"bride", "groom", "shortNames", "event", "dateLabel", "timeLabel", "startsAt", "timeZone", "venue", "address", "mapsUrl", "phrase"}
if not required_event_fields.issubset(event):
    errors.append("Event data is missing required official fields")
if event["startsAt"] != "2026-12-28T14:00:00-06:00":
    errors.append("Event start time no longer matches the official local date and time")
if event["timeZone"] != "America/Mexico_City":
    errors.append("Event time zone differs from America/Mexico_City")
if event["mapsUrl"] != "https://maps.app.goo.gl/6LgXZxjmRDWWbkSc6?g_st=aw":
    errors.append("Maps URL differs from the official invitation URL")

ics_bytes = (ROOT / "calendar/boda.ics").read_bytes()
ics = ics_bytes.decode("utf-8")
if b"\r\n" not in ics_bytes or b"\n" in ics_bytes.replace(b"\r\n", b""):
    errors.append("ICS line endings must be CRLF")
for line in ics.split("\r\n"):
    if line and len(line.encode("utf-8")) > 75:
        errors.append("ICS line exceeds the 75-octet folding limit")
if "DTSTART:20261228T200000Z" not in ics:
    errors.append("ICS start is not 14:00 in Mexico City (UTC-06:00)")
if "DTEND:" in ics or "DURATION:" in ics:
    errors.append("Do not invent an event end time")

registry = json.loads((ROOT / "data/guests.example.json").read_text(encoding="utf-8"))
if registry.get("testOnly") is not True or len(registry.get("guests", [])) != 1:
    errors.append("The public pass fixture must contain exactly one synthetic record")
if registry.get("guests", [{}])[0].get("folio") != "DEMO-001":
    errors.append("Unexpected pass fixture: use the synthetic DEMO-001 folio")
if not re.fullmatch(r"[A-Za-z0-9_-]{24,64}", registry.get("guests", [{}])[0].get("id", "")):
    errors.append("The demo ID does not meet the expected length and character set")

csv_template = (ROOT / "data/plantilla-invitados.csv").read_text(encoding="utf-8-sig").strip().splitlines()
if csv_template != ["nombre,apellido,mesa,personas,notas"]:
    errors.append("The public CSV template headers are incorrect or contain sample guest data")

for required in (
    "assets/optimized/tarjeta-frente.webp",
    "assets/optimized/tarjeta-reverso.webp",
    "assets/optimized/pase-impreso.webp",
    "assets/optimized/pase-demo.png",
    "data/plantilla-invitados.csv",
    "assets/mapa.png",
    "js/vendor/qrcode-generator.js",
    "js/qr.js",
    "js/vendor/QR-LICENSE.md",
    "js/supabase-config.js",
    "supabase/migrations/20261208000000_invitation_admin.sql",
    "supabase/functions/invite-lookup/index.ts",
    "supabase/functions/manage-invitations/index.ts",
    "supabase/functions/check-in/index.ts",
    ".nojekyll",
):
    if not (ROOT / required).exists():
        errors.append(f"Missing required file: {required}")

public_files = [path.relative_to(ROOT / "docs").as_posix() for path in (ROOT / "docs").rglob("*") if path.is_file()]
if public_files:
    if any("pase-0" in path and path.endswith(".png") for path in public_files):
        errors.append("Sequential source pass QR assets must not be in the Pages package")
    if any(path.lower().endswith(".pdf") for path in public_files):
        errors.append("Print source PDFs must not be in the Pages package")
    if "index.html" not in public_files:
        errors.append("docs/ is missing its entry page")
    for required in ("admin.html", "css/admin.css", "js/admin.js", "js/qr.js", "js/invitations.js", "js/supabase-config.js", "js/vendor/qrcode-generator.js", "data/plantilla-invitados.csv"):
        if required not in public_files:
            errors.append(f"docs/ is missing {required}")

browser_sources = [ROOT / "js/admin.js", ROOT / "js/qr.js", ROOT / "js/supabase-config.js", ROOT / "js/invitations.js"]
if any("SUPABASE_SERVICE_ROLE_KEY" in path.read_text(encoding="utf-8") for path in browser_sources):
    errors.append("A service-role key name must not appear in browser source")
if "GUEST_TOKEN_ENCRYPTION_KEY" in "\n".join(path.read_text(encoding="utf-8") for path in browser_sources):
    errors.append("The guest token encryption secret must not appear in browser source")

public_config = (ROOT / "js/supabase-config.js").read_text(encoding="utf-8")
if "SUPABASE_URL = 'https://" not in public_config or ".supabase.co" not in public_config:
    errors.append("The public Supabase project URL is not configured")
if "export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_" not in public_config:
    errors.append("The public Supabase publishable key is not configured")
if "service_role" in public_config.lower() or "SUPABASE_SERVICE_ROLE_KEY" in public_config:
    errors.append("A service-role credential must not appear in the public configuration")

map_qr = (ROOT / "index.html").read_text(encoding="utf-8")
main_css = (ROOT / "css/style.css").read_text(encoding="utf-8")
if 'class="map-qr"' not in map_qr or ".map-qr img" not in main_css or "aspect-ratio: 1 / 1" not in main_css:
    errors.append("The location QR must have a fixed square aspect ratio")
if 'color-scheme: only light' not in main_css:
    errors.append("The invitation must opt out of automatic dark color transformations where supported")

qr_module = (ROOT / "js/qr.js").read_text(encoding="utf-8")
invite_client = (ROOT / "js/invitations.js").read_text(encoding="utf-8")
admin_client = (ROOT / "js/admin.js").read_text(encoding="utf-8")
if "createQrSvg" not in invite_client or "createQrSvg" not in admin_client:
    errors.append("Invitation and administration must share the local QR generator")
if "margin: cellSize * 4" not in qr_module:
    errors.append("The personal QR must include a four-module quiet zone")
if "https://jcarmona-sys.github.io/JZ-inv/" not in qr_module:
    errors.append("Personal QR links must always use the production GitHub Pages origin")
if "INVITATION_BASE_URL || window.location.href" in invite_client or "window.location.origin" in admin_client:
    errors.append("Personal links must not depend on localhost or the current origin")
if 'id="qr-dialog"' not in map_qr or 'id="guest-qr-large"' not in map_qr:
    errors.append("The personal QR must include an accessible enlargement dialog")
if "data-action=\"qr-png\"" not in admin_client or "data-action=\"qr-svg\"" not in admin_client:
    errors.append("The guest panel must expose QR downloads in PNG and SVG")

if public_files:
    for relative in ("index.html", "admin.html", "css/style.css", "css/responsive.css", "css/admin.css", "js/app.js", "js/admin.js", "js/invitations.js", "js/qr.js", "js/supabase-config.js"):
        source = ROOT / relative
        packaged = ROOT / "docs" / relative
        if packaged.is_file() and source.read_bytes() != packaged.read_bytes():
            errors.append(f"Pages artifact is stale; rebuild docs/{relative}")

migration = (ROOT / "supabase/migrations/20261208000000_invitation_admin.sql").read_text(encoding="utf-8").lower()
for table in ("admin_users", "event_tables", "guests", "attendance"):
    if f"alter table public.{table} enable row level security" not in migration:
        errors.append(f"RLS is not enabled on {table}")
if "revoke all on public.admin_users, public.event_tables, public.guests, public.attendance from public, anon, authenticated" not in migration:
    errors.append("Direct browser table grants must be revoked")
if "grant execute on function public.lookup_invitation(text) to anon, authenticated" not in migration:
    errors.append("The limited public invitation lookup is not granted")

if errors:
    for error in errors:
        print(f"FAIL: {error}")
    raise SystemExit(1)

print("PASS: public and admin HTML references and IDs")
print("PASS: CSS brace balance")
print("PASS: official event data, local time and Maps URL")
print("PASS: ICS UTF-8, CRLF, folding and exact start time")
print("PASS: one synthetic test pass; no real guest list")
print("PASS: original artwork derivatives and GitHub Pages marker")
print("PASS: Supabase RLS migration, limited public lookup, and no frontend secrets")
