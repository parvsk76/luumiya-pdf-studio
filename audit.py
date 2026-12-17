#!/usr/bin/env python3
"""Fails the deploy if the built site has broken links, thin guides or missing SEO basics."""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
errors, titles, descs = [], {}, {}
pages = list(DIST.rglob("*.html"))

def exists(path):
    p = path.split("#")[0].split("?")[0]
    if p in ("", "/"):
        return (DIST / "index.html").exists()
    f = DIST / p.lstrip("/")
    return f.is_file() or Path(str(f) + ".html").is_file()

for f in pages:
    name, h = str(f.relative_to(DIST)), f.read_text(encoding="utf-8")
    noindex = 'content="noindex' in h
    for pattern, label in ((r"<title>(.+?)</title>", "title"), (r'name="description" content="(.+?)"', "description"), (r'rel="canonical" href="(.+?)"', "canonical")):
        m = re.search(pattern, h)
        if not m:
            errors.append(f"{name}: missing {label}")
        elif not noindex and label != "canonical":
            seen = titles if label == "title" else descs
            if m.group(1) in seen:
                errors.append(f"{name}: duplicate {label} with {seen[m.group(1)]}")
            seen[m.group(1)] = name
    if len(re.findall(r"<h1[ >]", h)) != 1:
        errors.append(f"{name}: needs exactly one h1")
    for link in re.findall(r'(?:href|src)="(/[^"]*)"', h):
        if not link.startswith("/api/") and not exists(link):
            errors.append(f"{name}: broken link {link}")
    for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', h, re.S):
        try:
            json.loads(block)
        except ValueError:
            errors.append(f"{name}: invalid JSON-LD")

guides = list((ROOT / "src/content/guides").glob("*.md"))
if not 10 <= len(guides) <= 12:
    errors.append(f"expected 10-12 guides, found {len(guides)}")
for g in guides:
    words = len(re.findall(r"[A-Za-z0-9][A-Za-z0-9’'.-]*", g.read_text(encoding="utf-8").split("\n---\n", 1)[1]))
    if not 800 <= words <= 1200:
        errors.append(f"{g.name}: {words} words (need 800-1200)")

for slug, low, high in (("about", 800, 1200), ("terms", 800, 1200), ("privacy-policy", 800, 1200), ("disclaimer", 800, 1200), ("contact", 350, 700)):
    raw = (ROOT / "src/content/pages" / (slug + ".html")).read_text(encoding="utf-8")
    body = re.sub(r"<!--.*?-->", "", raw, flags=re.S)
    body = re.sub(r"<[^>]+>", " ", body)
    words = len(re.findall(r"[A-Za-z0-9][A-Za-z0-9’'.-]*", body))
    if not low <= words <= high:
        errors.append(f"pages/{slug}.html: {words} words (need {low}-{high})")

for need in ("updates.json", "sitemap.xml", "robots.txt", "search-index.js", "_headers", "privacy-policy.html", "terms.html", "contact.html", "about.html", "disclaimer.html"):
    if not (DIST / need).exists():
        errors.append(f"missing {need}")

print("\n".join(errors) if errors else f"Audit passed: {len(pages)} HTML pages, {len(guides)} guides.")
sys.exit(1 if errors else 0)
