"""Validate JZ-inv static artifacts and the additive RSVP migration."""

import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
ERRORS = []
PHOTO_NAMES = {
    "01-zeret.webp", "02-javier.webp", "03-nosotros.webp",
    "04-nuestra-historia.webp", "05-compromiso.webp", "06-para-siempre.webp",
}


class References(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.refs = []
        self.ids = []
        self.anchors = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        for key in ("src", "href"):
            value = attrs.get(key, "")
            if key == "href" and value.startswith("#") and len(value) > 1:
                self.anchors.append(value[1:])
            elif key == "href" and "#" in value and not value.startswith(("https://", "http://", "mailto:", "data:")):
                self.anchors.append(value.split("#", 1)[1])
            if value and not value.startswith(("https://", "http://", "mailto:", "#", "data:")):
                self.refs.append(value.split("#", 1)[0].split("?", 1)[0])


for root in (ROOT, ROOT / "docs"):
    for page in ("index.html", "admin.html", "n/index.html"):
        path = root / page
        if not path.is_file():
            ERRORS.append(f"Missing page: {path.relative_to(ROOT)}")
            continue
        parser = References()
        parser.feed(path.read_text(encoding="utf-8"))
        if len(parser.ids) != len(set(parser.ids)):
            ERRORS.append(f"Duplicate HTML id in {path.relative_to(ROOT)}")
        for ref in parser.refs:
            if ref and not (path.parent / unquote(ref)).exists():
                ERRORS.append(f"Missing {path.relative_to(ROOT)} reference: {ref}")
        for anchor in parser.anchors:
            if anchor not in parser.ids:
                ERRORS.append(f"Missing {path.relative_to(ROOT)} anchor target: #{anchor}")

stylesheets = [*(ROOT / "css").glob("*.css"), ROOT / "n/style.css"]
for stylesheet in stylesheets:
    source = stylesheet.read_text(encoding="utf-8")
    if source.count("{") != source.count("}"):
        ERRORS.append(f"Unbalanced CSS braces: {stylesheet.relative_to(ROOT)}")
    for raw_url in re.findall(r"url\([\"']?([^\)\"'\s]+)", source):
        if raw_url.startswith(("data:", "https://", "http://", "#")):
            continue
        local_url = urlsplit(raw_url).path
        if local_url and not (stylesheet.parent / unquote(local_url)).exists():
            ERRORS.append(f"Missing CSS asset in {stylesheet.relative_to(ROOT)}: {raw_url}")

all_css = "\n".join(path.read_text(encoding="utf-8") for path in stylesheets)
defined_tokens = set(re.findall(r"--([\w-]+)\s*:", all_css))
used_tokens = set(re.findall(r"var\(--([\w-]+)", all_css))
for missing_token in sorted(used_tokens - defined_tokens):
    ERRORS.append(f"CSS references undefined design token: --{missing_token}")
tokens = (ROOT / "css/tokens.css").read_text(encoding="utf-8")
for required_token in ("--wine:", "--gold:", "--cream:", "--display:", "--body:", "--script:", "--measure:", "--shadow-card:", "--duration-fast:"):
    if required_token not in tokens:
        ERRORS.append(f"Shared design tokens are missing {required_token[:-1]}")

event = json.loads((ROOT / "data/event.json").read_text(encoding="utf-8"))
if event.get("startsAt") != "2026-12-28T14:00:00-06:00" or event.get("timeZone") != "America/Mexico_City":
    ERRORS.append("Official event date, time or timezone changed")
if event.get("mapsUrl") != "https://maps.app.goo.gl/6LgXZxjmRDWWbkSc6?g_st=aw":
    ERRORS.append("The official Google Maps destination changed")
ics = (ROOT / "calendar/boda.ics").read_bytes()
if b"BEGIN:VCALENDAR" not in ics or b"DTSTART:20261228T200000Z" not in ics or b"\r\n" not in ics:
    ERRORS.append("Calendar file is missing the event or CRLF format")

photos = ROOT / "assets/photos"
if {p.name for p in photos.glob("*.webp")} != PHOTO_NAMES:
    ERRORS.append("assets/photos must contain exactly the six approved WebP photos")
published_photos = ROOT / "docs/assets/photos"
if {p.name for p in published_photos.glob("*.webp")} != PHOTO_NAMES:
    ERRORS.append("The Pages artifact must contain exactly the six approved WebP photos")
for name in PHOTO_NAMES:
    source = photos / name
    published = published_photos / name
    if source.is_file() and published.is_file() and source.read_bytes() != published.read_bytes():
        ERRORS.append(f"Published image differs from approved optimized source: {name}")

index = (ROOT / "index.html").read_text(encoding="utf-8")
admin = (ROOT / "admin.html").read_text(encoding="utf-8")
admin_js = (ROOT / "js/admin.js").read_text(encoding="utf-8")
invite_js = (ROOT / "js/invitations.js").read_text(encoding="utf-8")
if 'class="map-qr"' not in index or "assets/mapa.png" not in index:
    ERRORS.append("The location QR must remain on the invitation")
for label, source in (("index.html", index), ("admin.html", admin), ("admin.js", admin_js), ("invitations.js", invite_js)):
    for forbidden in ("guest-qr", "qr-dialog", "qrcode-generator", "qr-png", "qr-svg", "scanner-video", "start-scanner", "pase-demo.png"):
        if forbidden in source:
            ERRORS.append(f"Personal QR or scanner UI remains in {label}: {forbidden}")
if "rsvp-form" not in index or "rsvp-response" not in invite_js or "rsvp_settings" not in admin_js:
    ERRORS.append("The guest RSVP or administrator RSVP controls are missing")
if 'name="referrer" content="no-referrer"' not in index:
    ERRORS.append("Personal invitation pages must not send referrer data")
if not all(f"assets/photos/{name}" in index for name in PHOTO_NAMES):
    ERRORS.append("The six approved photographs must be placed in the experience")
spotify_track = "2tw0PxSHWMSI5Syb5AnIPW"
if f'id="nuestra-cancion"' not in index or f"open.spotify.com/embed/track/{spotify_track}" not in index:
    ERRORS.append("The official Spotify Embed for the confirmed José Madero track is missing")
if f"https://open.spotify.com/track/{spotify_track}" not in index or 'referrerpolicy="no-referrer"' not in index:
    ERRORS.append("The Spotify fallback link or no-referrer privacy setting is missing")
if 'title="Spotify: Arrópame, de José Madero"' not in index or 'loading="lazy"' not in index:
    ERRORS.append("The accessible lazy-loaded Spotify iframe is missing")
if 'href="#nuestra-cancion"' not in index or 'aria-label="Ir a Nuestra canción"' not in index:
    ERRORS.append("The accessible floating shortcut to the music section is missing")
if "id=\"wedding-audio\"" in index or "assets/audio/" in index:
    ERRORS.append("Locally hosted audio must not be included when using Spotify Embed")
if 'allow="autoplay' in index or "?autoplay=" in index:
    ERRORS.append("Spotify Embed must not attempt autoplay")
if f"open.spotify.com/embed/track/{spotify_track}" in index and ("token=" in index or "folio=" in index):
    ERRORS.append("The Spotify embed URL must not include invite tokens or guest identifiers")
for page_name, source in (("index.html", index), ("admin.html", admin)):
    if 'css/tokens.css' not in source:
        ERRORS.append(f"The shared design system is not loaded in {page_name}")
    if "localhost" in source or "127.0.0.1" in source:
        ERRORS.append(f"A development-only address remains in {page_name}")

project_page = (ROOT / "n/index.html").read_text(encoding="utf-8")
project_app = (ROOT / "n/app.js").read_text(encoding="utf-8")
project_gate = (ROOT / "n/gate.mjs").read_text(encoding="utf-8")
project_css = (ROOT / "n/style.css").read_text(encoding="utf-8")
protected_static = project_page + project_app + project_gate + project_css
for private_copy in ("Zeret Rivera Catana", "Javier Carmona González", "De todos los caminos que pudimos tomar"):
    if private_copy.lower() in protected_static.lower():
        ERRORS.append("Private experience copy or identities must remain outside static files")
if "localStorage" in project_app or "sessionStorage" in project_app or "innerHTML" in project_app:
    ERRORS.append("Private experience must not persist credentials or inject untrusted HTML")
if "prefers-reduced-motion" not in project_css:
    ERRORS.append("The private experience must respect reduced-motion preferences")
expected_project_files = {"index.html", "style.css", "app.js", "gate.mjs"}
published_project_files = {path.name for path in (ROOT / "docs/n").glob("*") if path.is_file()}
if published_project_files != expected_project_files:
    ERRORS.append("The Pages package contains an unexpected file in the reserved route")
for path in (ROOT / "docs/n").glob("*"):
    if path.is_file() and path.suffix in {".html", ".js", ".mjs", ".css"}:
        source = path.read_text(encoding="utf-8")
        for private_copy in ("Zeret Rivera Catana", "Javier Carmona González", "De todos los caminos que pudimos tomar"):
            if private_copy.lower() in source.lower():
                ERRORS.append("Private experience copy or identities were copied into the static package")
if "2026-12-12T19:00:00.000Z" not in project_app or "2026-12-12T19:00:00.000Z" not in project_gate:
    ERRORS.append("The client lock must match the approved UTC release instant")

project_config = (ROOT / "supabase/config.toml").read_text(encoding="utf-8")
project_function = (ROOT / "supabase/functions/project-n/index.ts").read_text(encoding="utf-8")
if "[functions.project-n]\nverify_jwt = false" not in project_config:
    ERRORS.append("The server-time endpoint configuration is missing")
for marker in ("if (now < OPEN_AT)", "project_n_access", "admin_users", "Cache-Control", "no-store"):
    if marker.lower() not in project_function.lower():
        ERRORS.append(f"The protected endpoint is missing {marker}")
for forbidden in ("token_hash", "token_ciphertext", "folio", "rsvp_response"):
    if forbidden in project_function.lower():
        ERRORS.append(f"The private read-only view must not retrieve guest secrets: {forbidden}")
private_migration = (ROOT / "supabase/migrations/20261210110000_project_n_secure_release.sql").read_text(encoding="utf-8").lower()
for marker in ("project_n_access", "project_n_principals", "project_n_content", "enable row level security", "revoke all", "purpose"):
    if marker not in private_migration:
        ERRORS.append(f"The protected migration is missing {marker}")
for destructive in ("drop table", "truncate ", "delete from public.guests", "update public.guests set token_hash"):
    if destructive in private_migration:
        ERRORS.append(f"The protected migration contains a prohibited destructive/token operation: {destructive}")

demo = json.loads((ROOT / "data/guests.example.json").read_text(encoding="utf-8"))
if demo.get("testOnly") is not True or len(demo.get("guests", [])) != 1 or demo["guests"][0].get("folio") != "DEMO-001":
    ERRORS.append("The public personal invitation demonstration must remain synthetic")
if (ROOT / "JZ-inv_fotografias").exists() and "JZ-inv_fotografias/" not in (ROOT / ".gitignore").read_text(encoding="utf-8"):
    ERRORS.append("The temporary photography source folder must remain excluded from Git")

config = (ROOT / "js/supabase-config.js").read_text(encoding="utf-8")
if "SUPABASE_URL = 'https://" not in config or "SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_" not in config:
    ERRORS.append("The public Supabase URL and publishable key are not configured")
for source_path in (ROOT / "js/admin.js", ROOT / "js/invitations.js", ROOT / "js/app.js", ROOT / "js/supabase-config.js"):
    source = source_path.read_text(encoding="utf-8")
    if "SUPABASE_SERVICE_ROLE_KEY" in source or "GUEST_TOKEN_ENCRYPTION_KEY" in source:
        ERRORS.append(f"A backend secret name appears in browser code: {source_path.name}")

base_migration = (ROOT / "supabase/migrations/20261208000000_invitation_admin.sql").read_text(encoding="utf-8").lower()
for table in ("admin_users", "event_tables", "guests", "attendance"):
    if f"alter table public.{table} enable row level security" not in base_migration:
        ERRORS.append(f"RLS is not enabled on {table}")
rsvp_migration = (ROOT / "supabase/migrations/20261210000000_rsvp_redesign.sql").read_text(encoding="utf-8").lower()
for marker in ("add column if not exists rsvp_status", "submit_invitation_rsvp", "admin_update_guest_rsvp", "grant execute on function public.submit_invitation_rsvp(text, text) to service_role"):
    if marker not in rsvp_migration:
        ERRORS.append(f"RSVP migration is missing {marker}")
for destructive in ("drop table", "truncate ", "delete from public.guests", "update public.guests set token_hash"):
    if destructive in rsvp_migration:
        ERRORS.append(f"RSVP migration contains a prohibited destructive/token operation: {destructive}")

if ERRORS:
    for error in ERRORS:
        print(f"FAIL: {error}")
    raise SystemExit(1)

print("PASS: local and Pages HTML references and IDs")
print("PASS: official date, timezone, Maps URL, and ICS")
print("PASS: exactly six approved photos, byte-identical in Pages")
print("PASS: personalized RSVP and manual arrival UI; personal QR scanner removed")
print("PASS: synthetic demo only, no public guest list or browser secrets")
print("PASS: additive RSVP migration preserves guests and attendance history")
