#!/usr/bin/env python3
"""Regenerates og.png and app icons into src/static (needs Playwright). Run only when the brand changes."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src/content"))
from icons import svg, HUES  # noqa: E402
FONT = (ROOT / "src/static/fonts/plus-jakarta-sans-latin-wght-normal.woff2").as_uri()
LOGO = '<svg viewBox="0 0 40 40"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b3df5"/><stop offset=".6" stop-color="#c026d3"/><stop offset="1" stop-color="#ff5a3c"/></linearGradient></defs><rect width="40" height="40" rx="11" fill="url(#g)"/><path d="M13 9h10l6 6v16H13z" fill="#fff"/><path d="M23 9v6h6" fill="#e6d9ff"/><path d="M17 21h8M17 26h8" stroke="#7c3aed" stroke-width="2" stroke-linecap="round"/></svg>'
css = f"@font-face{{font-family:J;src:url({FONT});font-weight:200 800}}*{{box-sizing:border-box;margin:0}}body{{font-family:J,sans-serif}}.ic{{fill:none;stroke:#fff;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}}"
tiles = "".join(f'<div class="t" style="background:linear-gradient(135deg,{HUES[k][0]},{HUES[k][1]})">{svg(k)}</div>' for k in ["merge", "compress", "sign", "split", "redact", "pdf-to-image"])
og = f"""<style>{css}
body{{width:1200px;height:630px;background:radial-gradient(60% 80% at 100% 0,#ff5a3c55,transparent 60%),radial-gradient(50% 70% at 0 100%,#10b98133,transparent 60%),linear-gradient(135deg,#140d3d,#2b1a7a 60%,#5b21b6);color:#fff;padding:70px;position:relative;overflow:hidden}}
.l{{display:flex;align-items:center;gap:16px;font-size:44px;font-weight:800}}.l svg{{width:64px;height:64px}}
h1{{font-size:84px;line-height:1.02;letter-spacing:-3px;margin-top:60px;max-width:900px}}h1 b{{background:linear-gradient(120deg,#a78bfa,#f0abfc,#fdba74);-webkit-background-clip:text;color:transparent}}
p{{font-size:32px;margin-top:26px;color:#d9d0ff}}.r{{position:absolute;right:60px;bottom:60px;display:grid;grid-template-columns:repeat(3,110px);gap:18px}}
.t{{width:110px;height:110px;border-radius:32px;display:grid;place-items:center;box-shadow:0 16px 30px -12px #000a}}.t svg{{width:62px;height:62px}}.t:nth-child(even){{transform:translateY(-16px)}}</style>
<div class="l">{LOGO}Luumiya</div><h1>Free PDF tools that <b>never touch your files</b></h1><p>Merge · Compress · Sign · Convert · No upload</p><div class="r">{tiles}</div>"""
icon = lambda px: f"<style>{css}body{{width:{px}px;height:{px}px}}svg{{width:{px}px;height:{px}px}}</style>{LOGO}"
with sync_playwright() as p:
    b = p.chromium.launch()
    for name, html, w, h in [("og.png", og, 1200, 630), ("icon-512.png", icon(512), 512, 512), ("icon-192.png", icon(192), 192, 192), ("apple-touch-icon.png", icon(180), 180, 180)]:
        pg = b.new_page(viewport={"width": w, "height": h})
        pg.set_content(html); pg.wait_for_timeout(400)
        pg.screenshot(path=str(ROOT / "src/static" / name), omit_background=False)
    b.close()
print("assets written")
