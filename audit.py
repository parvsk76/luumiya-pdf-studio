#!/usr/bin/env python3
"""Fails the deploy if the built site has broken links, thin guides or missing SEO basics."""
import html, json, re, sys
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
    for m in re.finditer(r"<label\b[^>]*aria-hidden", h):
        errors.append(f"{name}: aria-hidden on a label (wrap it in a div instead)")
    for m in re.finditer(r"<div\b(?![^>]*\brole=)[^>]*\baria-label=", h):
        errors.append(f"{name}: aria-label on a div without a role")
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
if not 10 <= len(guides) <= 24:
    errors.append(f"expected 10-24 guides, found {len(guides)}")
for g in guides:
    words = len(re.findall(r"[A-Za-z0-9][A-Za-z0-9’'.-]*", g.read_text(encoding="utf-8").split("\n---\n", 1)[1]))
    if not 800 <= words <= 1200:
        errors.append(f"{g.name}: {words} words (need 800-1200)")

def words(p):
    m = re.search(r"<main.*?</main>", p.read_text(encoding="utf-8"), re.S)
    t = re.sub(r"<script.*?</script>|<style.*?</style>|<nav class=\"toc\".*?</nav>|<[^>]+>", " ", m.group(0), flags=re.S)
    return len(re.findall(r"[A-Za-z0-9][A-Za-z0-9’'.-]*", html.unescape(t)))

for name in ("about", "contact", "privacy-policy", "terms", "disclaimer", "faq", "editorial-policy"):
    n = words(DIST / f"{name}.html")
    top = 1500 if name == "privacy-policy" else 1200  # includes the server-mode disclosure
    if not 800 <= n <= top:
        errors.append(f"{name}: {n} words (need 800-1200)")
for f in DIST.glob("*.html"):
    if f.stem in ("index", "404", "account", "admin", "reset-password", "sitemap", "blog", "about", "contact", "privacy-policy", "terms", "disclaimer", "faq", "editorial-policy"):
        continue
    n = words(f)
    if n < 420:
        errors.append(f"{f.name}: tool page has only {n} words (need 420+)")

for need in ("og.png", "icon-512.png", "manifest.webmanifest", "sitemap.html", "fonts/plus-jakarta-sans-latin-wght-normal.woff2", "sitemap.xml", "robots.txt", "search-index.js", "_headers", "privacy-policy.html", "terms.html", "contact.html", "about.html", "disclaimer.html"):
    if not (DIST / need).exists():
        errors.append(f"missing {need}")

print("\n".join(errors) if errors else f"Audit passed: {len(pages)} HTML pages, {len(guides)} guides.")
sys.exit(1 if errors else 0)
