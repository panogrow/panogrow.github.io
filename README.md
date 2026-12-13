# panogrow.github.io
PanoGrow: Text-to-Panoramic-3D Scene Generation via Prior-Driven Lifting and Progressive Composition

Static project page (HTML, CSS, JavaScript; no build step, no external dependencies).

## Structure

```
index.html            page shell: title, resource buttons, SEO metadata
data/manifest.json    all video sections and videos (order, titles, layouts)
assets/css/style.css  styles
assets/js/main.js     renders sections from the manifest; lazy loading and playback
assets/img/           logo, favicons, social preview image
tools/prerender.py    copies section headings and video titles into index.html for search engines
media/videos/<cat>/   web-ready MP4 (H.264, metadata removed)
media/posters/<cat>/  poster frames
```

## Editing videos

Edit `data/manifest.json`:

- Reorder sections or items by moving them in the list.
- Hide an item with `"hidden": true`, or a whole section with `"enabled": false`.
- Add an item with `src`, `poster`, `width`, `height` and `title` (optional `subtitle`).
- Layouts: `showcase`, `grid` (with `columns`), `tabs`, `groups` (items share a `group`), and `prose` (for future text sections, with an `html` field).

After editing the manifest, run `python tools/prerender.py`. It refreshes the plain-HTML copy of the
section headings and video titles in `index.html`, which search engines read without running JavaScript.

## Resource buttons

The Paper, Dataset / Benchmark and Evaluation Code buttons are in `index.html`.
Replace a `<span class="resource is-soon">` with `<a class="resource" href="...">` once the resource is public.
