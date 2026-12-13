"""Write crawlable HTML for the video sections into index.html.

The page renders its video sections from data/manifest.json with JavaScript.
This script copies the section headings, descriptions and video titles into
index.html as plain HTML, so search engines and link previews that do not run
JavaScript still see them. main.js replaces this HTML when the page loads.

Run it after editing data/manifest.json:   python tools/prerender.py
"""
import html
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
MANIFEST = ROOT / "data" / "manifest.json"


def esc(s):
    return html.escape(str(s), quote=True)


def visible(items):
    return [i for i in items or [] if not i.get("hidden")]


def item_label(it):
    parts = [it.get("group") if it.get("group") and it.get("group") != it.get("title") else None,
             it.get("title"), it.get("subtitle")]
    return " · ".join(p for p in parts if p)


def main():
    m = json.loads(MANIFEST.read_text(encoding="utf-8"))
    sections = [s for s in m.get("sections", [])
                if s.get("enabled") is not False and (s.get("layout") == "prose" or visible(s.get("items")))]

    nav = "".join(f'<li><a href="#{esc(s["id"])}">{esc(s["nav"])}</a></li>' for s in sections if s.get("nav"))

    out = []
    for i, s in enumerate(sections):
        layout = s.get("layout", "grid")
        tint = " is-tinted" if i % 2 == 0 else ""
        wide = " is-wide" if layout == "grid" and (s.get("columns") or 3) >= 3 else ""
        head = []
        if s.get("kicker"):
            head.append(f'<p class="kicker">{esc(s["kicker"])}</p>')
        head.append(f'<h2 id="{esc(s["id"])}-title">{esc(s["title"])}</h2>')
        if s.get("description"):
            head.append(f'<p class="section-desc">{esc(s["description"])}</p>')
        items = "".join(f"<li>{esc(item_label(it))}</li>" for it in visible(s.get("items")))
        body = f'<ul class="crawl-list">{items}</ul>' if items else ""
        out.append(
            f'<section class="section is-{esc(layout)}{tint}" id="{esc(s["id"])}" aria-labelledby="{esc(s["id"])}-title">'
            f'<div class="section-inner{wide}"><header class="section-head">{"".join(head)}</header>{body}</div></section>'
        )

    page = INDEX.read_text(encoding="utf-8")
    page, n1 = re.subn(r"(<!-- prerender:nav -->).*?(<!-- /prerender:nav -->)",
                       lambda mm: mm.group(1) + nav + mm.group(2), page, flags=re.S)
    page, n2 = re.subn(r"(<!-- prerender:sections -->).*?(<!-- /prerender:sections -->)",
                       lambda mm: mm.group(1) + "\n" + "\n".join(out) + "\n" + mm.group(2), page, flags=re.S)
    if n1 != 1 or n2 != 1:
        raise SystemExit("prerender markers not found in index.html")
    INDEX.write_text(page, encoding="utf-8", newline="\n")
    print(f"prerendered {len(sections)} sections")


if __name__ == "__main__":
    main()
