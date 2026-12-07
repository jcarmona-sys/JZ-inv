"""Write standards-compatible ICS files using CRLF and no invented end time."""

from datetime import datetime, timezone
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
event = json.loads((ROOT / "data/event.json").read_text(encoding="utf-8"))
start = datetime.fromisoformat(event["startsAt"]).astimezone(timezone.utc)
stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

def escape_text(value: str) -> str:
    return value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JZ-inv//Zeret and Javier Wedding//ES-MX",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    "UID:zeret-javier-20261228@jz-inv",
    f"DTSTAMP:{stamp}",
    f"DTSTART:{start.strftime('%Y%m%dT%H%M%SZ')}",
    f"SUMMARY:{escape_text(event['event'] + ' — ' + event['shortNames'])}",
    f"LOCATION:{escape_text(event['venue'] + ', ' + event['address'])}",
    f"DESCRIPTION:{escape_text(event['phrase'])}",
    f"URL:{event['mapsUrl']}",
    "END:VEVENT",
    "END:VCALENDAR",
]

def fold_ics_line(line: str) -> list[str]:
    chunks = []
    current = ""
    for character in line:
        if current and len((current + character).encode("utf-8")) > 75:
            original_separator = current.endswith(" ")
            chunks.append(current.rstrip(" "))
            current = ("  " if original_separator else " ") + character
        else:
            current += character
    chunks.append(current)
    return chunks


ics = "\r\n".join(chunk for line in lines for chunk in fold_ics_line(line)) + "\r\n"
for relative in ("calendar/boda.ics", "boda.ics"):
    destination = ROOT / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(ics.encode("utf-8"))
    print(destination.relative_to(ROOT))
