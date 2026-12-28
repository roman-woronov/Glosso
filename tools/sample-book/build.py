#!/usr/bin/env python3
"""Build the bundled sample book from the plain text of Kafka's "Die Verwandlung" (1917, public domain).

    python3 tools/sample-book/build.py 22367-8.txt app/public/books/die-verwandlung.epub

The transcription is Project Gutenberg's ebook 22367, with its header and footer removed.
"""
import html
import re
import sys
import zipfile

source, target = sys.argv[1:3]
text = open(source, encoding="latin-1").read().replace("\r", "")
text = text[text.index("*** START"):text.index("End of the Project Gutenberg")]
parts = re.split(r"\n\s*(I{1,3})\.\s*\n", text)
chapters = list(zip(parts[1::2], parts[2::2]))
assert [n for n, _ in chapters] == ["I", "II", "III"]


def page(title, body):
    return f"""<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="de" xml:lang="de">
<head><title>{title}</title><link rel="stylesheet" type="text/css" href="book.css"/></head>
<body>{body}</body></html>"""


def paragraphs(body):
    for p in re.split(r"\n\s*\n", body.strip().replace("--", "–")):
        yield f"<p>{html.escape(' '.join(p.split()), quote=False)}</p>"


files = {f"{n}.xhtml": page(f"Kapitel {n}", f"<h1>{n}</h1>\n" + "\n".join(paragraphs(b))) for n, b in chapters}
names = [n for n, _ in chapters]
items = "".join(f'<item id="c{n}" href="{n}.xhtml" media-type="application/xhtml+xml"/>' for n in names)
spine = "".join(f'<itemref idref="c{n}"/>' for n in names)
toc = "".join(f'<li><a href="{n}.xhtml">Kapitel {n}</a></li>' for n in names)
files["nav.xhtml"] = page("Inhalt", f'<nav epub:type="toc"><ol>{toc}</ol></nav>')
files["book.css"] = "h1{text-align:center;font-weight:normal;margin:2em 0}p{margin:0;text-indent:1.4em}h1+p{text-indent:0}"
files["book.opf"] = f"""<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">glosso:die-verwandlung</dc:identifier>
<dc:title>Die Verwandlung</dc:title><dc:creator>Franz Kafka</dc:creator><dc:language>de</dc:language>
<meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="css" href="book.css" media-type="text/css"/>{items}</manifest><spine>{spine}</spine></package>"""
container = """<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>"""

with zipfile.ZipFile(target, "w") as z:
    def add(name, data, method=zipfile.ZIP_DEFLATED):
        z.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), data, method)
    add("mimetype", "application/epub+zip", zipfile.ZIP_STORED)
    add("META-INF/container.xml", container)
    for name, data in files.items():
        add(name, data)
