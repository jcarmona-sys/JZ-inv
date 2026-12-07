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


parser = LocalReferences()
html = (ROOT / "index.html").read_text(encoding="utf-8")
parser.feed(html)
if len(parser.ids) != len(set(parser.ids)):
    errors.append("HTML contains duplicate id attributes")

for reference in parser.references:
    if not reference:
        continue
    path = ROOT / reference
    if not path.exists():
        errors.append(f"Missing local reference: {reference}")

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

for required in (
    "assets/optimized/tarjeta-frente.webp",
    "assets/optimized/tarjeta-reverso.webp",
    "assets/optimized/pase-impreso.webp",
    "assets/optimized/pase-demo.png",
    "assets/mapa.png",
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

if errors:
    for error in errors:
        print(f"FAIL: {error}")
    raise SystemExit(1)

print("PASS: HTML local references and IDs")
print("PASS: CSS brace balance")
print("PASS: official event data, local time and Maps URL")
print("PASS: ICS UTF-8, CRLF, folding and exact start time")
print("PASS: one synthetic test pass; no real guest list")
print("PASS: original artwork derivatives and GitHub Pages marker")
