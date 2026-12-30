#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

python3 - "$@" <<'PY'
import argparse
from datetime import date
from pathlib import Path
import re
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET

parser = argparse.ArgumentParser(
    prog="updatetime.sh",
    description="Update dates for sitemap pages whose content changed significantly.",
    epilog="Example: ./updatetime.sh /design/ /gallery/galleryitem11/",
)
parser.add_argument("paths", nargs="+", metavar="/PAGE/", help="canonical paths listed in sitemap.xml")
paths = dict.fromkeys(parser.parse_args().paths)

namespace = "http://www.sitemaps.org/schemas/sitemap/0.9"
ET.register_namespace("", namespace)
sitemap = Path("sitemap.xml")
original_sitemap = sitemap.read_text(encoding="utf-8")
xml_parser = ET.XMLParser(target=ET.TreeBuilder(insert_comments=True))
root = ET.fromstring(original_sitemap, parser=xml_parser)
entries = {}
for entry in root.findall(f"{{{namespace}}}url"):
    loc = entry.find(f"{{{namespace}}}loc")
    url = urlsplit(loc.text.strip())
    if url.scheme == "https" and url.netloc == "www.hoganpools.com":
        entries[url.path] = entry

for path in paths:
    if path not in entries:
        parser.error(f"{path!r} is not a canonical path in sitemap.xml")

today = date.today()
iso = today.isoformat()
human = f"{today:%B} {today.day}, {today.year}"
footer_date = re.compile(
    r'(<time\b[^>]*\bdatetime=")\d{4}-\d{2}-\d{2}'
    r'("[^>]*>[^<]*?\bLast updated )[A-Z][a-z]+ \d{1,2}, \d{4}'
)
page_updates = {}
sitemap_changed = False
for path in paths:
    file = Path(path.lstrip("/"))
    if path.endswith("/"):
        file /= "index.html"
    if not file.is_file():
        parser.error(f"{path!r} has no local page at {file}")
    original = file.read_text(encoding="utf-8")
    updated = footer_date.sub(lambda match: f"{match[1]}{iso}{match[2]}{human}", original)
    if updated != original:
        page_updates[file] = updated

    entry = entries[path]
    lastmod = entry.find(f"{{{namespace}}}lastmod")
    if lastmod is None:
        loc = entry.find(f"{{{namespace}}}loc")
        lastmod = ET.Element(f"{{{namespace}}}lastmod")
        lastmod.tail = loc.tail
        loc.tail = entry.text
        entry.insert(list(entry).index(loc) + 1, lastmod)
    if lastmod.text != iso:
        lastmod.text = iso
        sitemap_changed = True

for file, updated in page_updates.items():
    file.write_text(updated, encoding="utf-8")
    print(f"Updated {file}")

if sitemap_changed:
    xml = ET.tostring(root, encoding="unicode")
    sitemap.write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n{xml}\n', encoding="utf-8")
    print(f"Updated sitemap dates for {', '.join(paths)}")
PY
