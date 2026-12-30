#!/usr/bin/env python3
"""Regenerates og.png, app icons, and favicon.ico into src/static (needs Playwright)."""
import shutil
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src/content"))
from icons import svg, HUES  # noqa: E402

FONT_PATH = ROOT / "src/static/fonts/plus-jakarta-sans-latin-wght-normal.woff2"
FONT_FACE = (
    f"@font-face{{font-family:J;src:url({FONT_PATH.as_uri()});font-weight:200 800}}"
    if FONT_PATH.exists()
    else ""
)


def make_logo(grad_id: str) -> str:
    return (
        f'<svg viewBox="0 0 40 40"><defs><linearGradient id="{grad_id}" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#5b3df5"/><stop offset=".6" stop-color="#c026d3"/>'
        '<stop offset="1" stop-color="#ff5a3c"/></linearGradient></defs>'
        f'<rect width="40" height="40" rx="11" fill="url(#{grad_id})"/>'
        '<path d="M13 9h10l6 6v16H13z" fill="#fff"/><path d="M23 9v6h6" fill="#e6d9ff"/>'
        '<path d="M17 21h8M17 26h8" stroke="#7c3aed" stroke-width="2" stroke-linecap="round"/></svg>'
    )


css = (
    f"{FONT_FACE}*{{box-sizing:border-box;margin:0}}body{{font-family:J,sans-serif}}"
    ".ic{{fill:none;stroke:#fff;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}}"
)
tiles = "".join(
    f'<div class="t" style="background:linear-gradient(135deg,{HUES[k][0]},{HUES[k][1]})">{svg(k)}</div>'
    for k in ["merge", "compress", "sign", "split", "redact", "pdf-to-image"]
)
og = (
    f"<style>{css}"
    "body{width:1200px;height:630px;background:radial-gradient(60% 80% at 100% 0,#ff5a3c55,transparent 60%),"
    "radial-gradient(50% 70% at 0 100%,#10b98133,transparent 60%),linear-gradient(135deg,#140d3d,#2b1a7a 60%,#5b21b6);"
    "color:#fff;padding:70px;position:relative;overflow:hidden}"
    ".l{display:flex;align-items:center;gap:16px;font-size:44px;font-weight:800}.l svg{width:64px;height:64px}"
    "h1{font-size:84px;line-height:1.02;letter-spacing:-3px;margin-top:60px;max-width:900}"
    "h1 b{background:linear-gradient(120deg,#a78bfa,#f0abfc,#fdba74);-webkit-background-clip:text;color:transparent}"
    "p{font-size:32px;margin-top:26px;color:#d9d0ff}"
    ".r{position:absolute;right:60px;bottom:60px;display:grid;grid-template-columns:repeat(3,110px);gap:18px}"
    ".t{width:110px;height:110px;border-radius:32px;display:grid;place-items:center;box-shadow:0 16px 30px -12px #000a}"
    ".t svg{width:62px;height:62px}.t:nth-child(even){transform:translateY(-16px)}</style>"
    f'<div class="l">{make_logo("g_og")}Luumiya</div><h1>Free PDF tools that <b>never touch your files</b></h1>'
    f'<p>Merge · Compress · Sign · Convert · No upload</p><div class="r">{tiles}</div>'
)
icon_html = lambda px, gid: (
    f"<style>{css}body{{width:{px}px;height:{px}px}}svg{{width:{px}px;height:{px}px}}</style>{make_logo(gid)}"
)

TARGETS = [
    ("og.png", og, 1200, 630),
    ("icon-512.png", icon_html(512, "g_512"), 512, 512),
    ("icon-192.png", icon_html(192, "g_192"), 192, 192),
    ("apple-touch-icon.png", icon_html(180, "g_180"), 180, 180),
    ("icon-96.png", icon_html(96, "g_96"), 96, 96),
    ("icon-48.png", icon_html(48, "g_48"), 48, 48),
]

out_dir = ROOT / "src/static"
out_dir.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch()
    for name, html_doc, w, h in TARGETS:
        pg = b.new_page(viewport={"width": w, "height": h})
        pg.set_content(html_doc)
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(out_dir / name), omit_background=False)
        pg.close()
    b.close()

try:
    from PIL import Image
    sizes = [(16, 16), (32, 32), (48, 48)]
    base_img = Image.open(out_dir / "icon-512.png").convert("RGBA")
    imgs = [base_img.resize(s, Image.Resampling.LANCZOS) for s in sizes]
    imgs[0].save(out_dir / "favicon.ico", format="ICO", sizes=sizes, append_images=imgs[1:])
    print("favicon.ico written (multi-size ICO)")
except Exception as exc:
    print(f"WARNING: Pillow ICO generation failed ({exc}); copying icon-48.png as fallback", file=sys.stderr)
    shutil.copyfile(out_dir / "icon-48.png", out_dir / "favicon.ico")

print("assets written")
