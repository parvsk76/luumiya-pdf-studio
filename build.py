#!/usr/bin/env python3
"""Static site build: python3 build.py  ->  dist/"""
import html, json, re, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC, DIST = ROOT / "src", ROOT / "dist"
sys.path.insert(0, str(SRC / "content"))
from tools import TOOLS  # noqa: E402

CFG = json.loads((ROOT / "site.json").read_text(encoding="utf-8"))
BASE = CFG["url"].rstrip("/")
ADS = bool(CFG["adsense_client"])
esc = lambda s: html.escape(str(s), quote=True)
PDF_ICON = ('<svg class="ico" viewBox="0 0 48 48" aria-hidden="true" focusable="false">'
            '<path class="pg" d="M12 4h18l10 10v28a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="#fff" stroke="#e11d74" stroke-width="2.5"/>'
            '<path d="M30 4v10h10" fill="#ffd0e4" stroke="#e11d74" stroke-width="2.5" stroke-linejoin="round"/>'
            '<rect x="10" y="24" width="28" height="12" rx="3" fill="#e11d74"/>'
            '<text x="24" y="33.5" text-anchor="middle" font-size="8" font-weight="700" fill="#fff" font-family="Arial">PDF</text></svg>')
BELL = ('<button type="button" class="bell" id="bell" aria-label="What\'s new"><span aria-hidden="true">🔔</span>'
        '<i class="dot" hidden></i></button>')
CONSENT_DEFAULT = ("<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}"
                   "gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'});</script>")

def inline(s):
    s = esc(s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    return re.sub(r"\[([^\]]+)\]\((/[^)\s]*|https://[^)\s]+)\)", r'<a href="\2">\1</a>', s)

def markdown(text):
    out = []
    for block in re.split(r"\n\s*\n", text.strip()):
        lines = block.split("\n")
        if lines[0].startswith("## "):
            out.append(f"<h2>{inline(lines[0][3:])}</h2>"); lines = lines[1:]
        if not lines:
            continue
        if all(l.startswith("- ") for l in lines):
            out.append("<ul>" + "".join(f"<li>{inline(l[2:])}</li>" for l in lines) + "</ul>")
        elif all(re.match(r"\d+\. ", l) for l in lines):
            out.append("<ol>" + "".join(f"<li>{inline(l.split(' ', 1)[1])}</li>" for l in lines) + "</ol>")
        else:
            out.append(f"<p>{inline(' '.join(lines))}</p>")
    return "\n".join(out)

GUIDES = {}
for f in sorted((SRC / "content/guides").glob("*.md")):
    head, body = f.read_text(encoding="utf-8").split("\n---\n", 1)
    meta = dict(line.split(": ", 1) for line in head.splitlines())
    GUIDES[f.stem] = {**meta, "slug": f.stem, "body": body}

NAV = [("/#tools", "Tools"), ("/blog", "Guides"), ("/about", "About"), ("/account", "My account")]
FOOT = [("/about", "About"), ("/contact", "Contact"), ("/privacy-policy", "Privacy Policy"), ("/terms", "Terms"), ("/disclaimer", "Disclaimer"), ("/blog", "Guides"), ("#cookie-settings", "Cookie settings")]

def ad():
    """Ad slot: only on content areas, always well below tools and forms. Empty until AdSense is configured."""
    if not (ADS and CFG["adsense_slot"]):
        return ""
    return (f'<aside class="ad" aria-label="Advertisement"><small>Advertisement</small><ins class="adsbygoogle" style="display:block" '
            f'data-ad-client="{esc(CFG["adsense_client"])}" data-ad-slot="{esc(CFG["adsense_slot"])}" data-ad-format="auto" data-full-width-responsive="true"></ins>'
            '<script src="/js/ads.js" defer></script></aside>')

PAGES = []

def page(path, title, desc, body, *, scripts=(), schema=(), index=True, ads=False, kind="page"):
    url = BASE + (path if path != "/" else "/")
    head = [f"<title>{esc(title)}</title>", f'<meta name="description" content="{esc(desc)}">', f'<link rel="canonical" href="{url}">',
            f'<meta property="og:title" content="{esc(title)}">', f'<meta property="og:description" content="{esc(desc)}">',
            f'<meta property="og:url" content="{url}">', f'<meta property="og:type" content="{"article" if kind == "guide" else "website"}">',
            f'<meta property="og:site_name" content="{esc(CFG["name"])}">', '<meta name="twitter:card" content="summary">']
    if not index:
        head.append('<meta name="robots" content="noindex,nofollow">')
    if CFG["google_site_verification"]:
        head.append(f'<meta name="google-site-verification" content="{esc(CFG["google_site_verification"])}">')
    if ADS:
        head.append(CONSENT_DEFAULT)
    if ADS and ads:
        head.append(f'<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={esc(CFG["adsense_client"])}" crossorigin="anonymous"></script>')
    for s in schema:
        head.append('<script type="application/ld+json">' + json.dumps({"@context": "https://schema.org", **s}).replace("<", "\\u003c") + "</script>")
    doc = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
{chr(10).join(head)}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/css/style.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header><div class="wrap"><a class="logo" href="/">{PDF_ICON}<span>Luumiya</span></a><nav aria-label="Main">{"".join(f'<a href="{h}">{t}</a>' for h, t in NAV)}</nav>{BELL}</div></header>
<main id="main" class="wrap">
{body}
</main>
<footer><div class="wrap"><p>{"".join(f'<a href="{h}">{t}</a>' for h, t in FOOT)}</p><p>{"".join(f'<a href="/{t["slug"]}">{t["name"]}</a>' for t in TOOLS)}</p><p>© {CFG["updated"][:4]} {esc(CFG["name"])} · Managed by {esc(CFG["owner"])} · Your files are processed on your device.</p></div></footer>
{"".join(scripts)}<script src="/js/consent.js" defer></script><script src="/js/updates.js" defer></script>
</body>
</html>
"""
    out = DIST / ("index.html" if path == "/" else path.lstrip("/") + ".html")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(doc, encoding="utf-8")
    if index:
        PAGES.append({"url": path, "title": title, "desc": desc, "kind": kind})

def tool_cards(exclude=None):
    return '<ul class="grid">' + "".join(f'<li><a href="/{t["slug"]}">{PDF_ICON}<b>{t["name"]}</b><small>{t["card"]}</small></a></li>' for t in TOOLS if t["slug"] != exclude) + "</ul>"

def guide_cards(slugs):
    return '<ul class="grid">' + "".join(f'<li><a href="/blog/{s}"><b>{esc(GUIDES[s]["title"])}</b><small>{esc(GUIDES[s]["desc"])}</small></a></li>' for s in slugs) + "</ul>"

def crumbs(*items):
    trail = [("/", "Home"), *items]
    nav = '<p class="crumbs">' + " › ".join(f'<a href="{u}">{esc(n)}</a>' for u, n in trail[:-1]) + f" › {esc(trail[-1][1])}</p>"
    return nav, {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": BASE + u} for i, (u, n) in enumerate(trail)]}

APP = '<script src="/js/app.js" defer></script>'

def build():
    shutil.rmtree(DIST, ignore_errors=True)
    shutil.copytree(SRC / "static", DIST)

    reviews = """<section id="reviews" class="narrow"><h2>What users say</h2><div id="review-list"><p>Loading reviews…</p></div>
<details><summary>Write a review</summary><form id="review-form"><div class="row"><label class="f">Name<input type="text" name="name" required minlength="2" maxlength="40"></label>
<label class="f">Rating<select name="rating" required><option value="">Choose</option><option value="5">5 – Excellent</option><option value="4">4 – Good</option><option value="3">3 – Average</option><option value="2">2 – Poor</option><option value="1">1 – Bad</option></select></label></div>
<label class="f">Your experience<textarea name="body" rows="3" required minlength="15" maxlength="600"></textarea></label>
<label class="hp" aria-hidden="true">Leave empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
<button class="btn">Submit review</button><p id="review-msg" role="status"></p><p><small>Reviews are moderated and shown publicly. No links or private details.</small></p></form></details></section>"""

    home = f"""<section class="hero"><span class="eyebrow"><span class="pulse"></span>Runs on your device · Nothing uploaded</span>
<h1>Free PDF tools that keep your files with you</h1>
<p class="lead">Merge, split, compress, redact, sign and convert documents right in your browser. Your files are not uploaded.</p>
<ul class="badges"><li>No upload</li><li>No sign-up needed</li><li>No watermark added</li><li>Works on mobile and desktop</li></ul></section>
<h2 id="tools">Choose a tool</h2>{tool_cards()}
<h2>How your privacy is protected</h2>
<div class="narrow"><p>Ordinary online converters send your document to their server. Here the page downloads the tool to <em>your</em> device and does the work there. That suits marksheets, ID copies, bank statements and contracts.</p>
<p class="note"><strong>Honest limits:</strong> speed depends on your device, each file is limited to 100 MB, and some jobs (strong compression, redaction) turn pages into images. Every tool page lists its limitations.</p></div>
<h2>Popular guides</h2>{guide_cards(["compress-pdf-to-200kb-for-online-forms", "mask-aadhaar-before-sharing", "how-to-merge-pdf-files", "how-to-redact-pdf-safely", "electronic-signature-vs-digital-signature", "image-to-pdf-guide"])}
<p><a href="/blog">All guides →</a></p>
{ad()}
{reviews}"""
    page("/", "Luumiya – Free PDF Tools Online: Merge, Compress, Sign, No Upload",
         "Free private PDF tools: merge, split, compress to KB, redact, sign, convert and invoice generator. Files are processed in your browser, never uploaded.",
         home, scripts=[APP], ads=True, schema=[{"@type": "WebSite", "name": CFG["name"], "url": BASE + "/"},
                                                  {"@type": "Organization", "name": CFG["name"], "url": BASE + "/", "email": CFG["email"]}])

    for t in TOOLS:
        nav, bc = crumbs(("/" + t["slug"], t["name"]))
        li = lambda xs: "".join(f"<li>{esc(x)}</li>" for x in xs)
        body = f"""{nav}<h1>{esc(t["h1"])}</h1><p class="lead">{esc(t["intro"])}</p>
<div class="tool"><div id="app" data-tool="{t["id"]}"><p>Loading the tool…</p></div><noscript><p>Please enable JavaScript to use this tool.</p></noscript></div>
<p id="presets"></p>
<div class="narrow"><h2>How to use {esc(t["name"])}</h2><ol>{li(t["steps"])}</ol>
<h2>Good to know</h2><ul>{li(t["limits"])}</ul>
<h2>Questions</h2>{"".join(f"<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>" for q, a in t["faq"])}
<p>Read our <a href="/privacy-policy">privacy policy</a> and <a href="/disclaimer">disclaimer</a>.</p></div>
{ad()}
<h2>Related guides</h2>{guide_cards(t["guides"])}
<h2>More tools</h2>{tool_cards(t["slug"])}"""
        libs = ['<script src="/vendor/pdf-lib.min.js"></script>']
        if t["id"] in ("split", "pdf-to-image"):
            libs.append('<script src="/vendor/jszip.min.js"></script>')
        page("/" + t["slug"], t["title"], t["desc"], body, ads=True, kind="tool",
             scripts=libs + ['<script type="module" src="/js/tools.js"></script>', APP],
             schema=[{"@type": "WebApplication", "name": t["name"], "url": f'{BASE}/{t["slug"]}', "applicationCategory": "UtilitiesApplication", "operatingSystem": "Any", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "INR"}},
                     bc, {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in t["faq"]]}])

    page("/blog", "PDF Guides and How-Tos – Luumiya Blog", "Practical guides on compressing, merging, redacting, signing and converting PDFs, plus invoices.",
         f'<h1>Guides</h1><p class="lead">Practical help for everyday document work.</p>{guide_cards(list(GUIDES))}{ad()}', ads=True)

    slugs = list(GUIDES)
    by_slug = {t["slug"]: t for t in TOOLS}
    for i, (slug, g) in enumerate(GUIDES.items()):
        nav, bc = crumbs(("/blog", "Guides"), ("/blog/" + slug, g["title"]))
        t = by_slug[g["tool"]]
        same = [s for s in slugs if s != slug and GUIDES[s]["tool"] == g["tool"]]
        related = (same + [slugs[(i + k) % len(slugs)] for k in (1, 2, 3, 4)])
        related = list(dict.fromkeys(s for s in related if s != slug))[:3]
        body = f"""{nav}<article class="narrow"><h1>{esc(g["title"])}</h1><p class="lead">{esc(g["desc"])}</p>
<p><small>By {esc(CFG["owner"])} · Updated {CFG["updated"]}</small></p>
<p class="note">Try it now: <a href="/{t["slug"]}">{t["name"]}</a>. Free, and your file is not uploaded.</p>
{markdown(g["body"])}</article>
{ad()}
<h2>Read next</h2>{guide_cards(related)}"""
        page("/blog/" + slug, g["title"] + " | Luumiya", g["desc"], body, ads=True, kind="guide",
             schema=[{"@type": "BlogPosting", "headline": g["title"], "description": g["desc"], "datePublished": CFG["updated"], "dateModified": CFG["updated"],
                      "author": {"@type": "Person", "name": CFG["owner"]}, "mainEntityOfPage": f"{BASE}/blog/{slug}"}, bc])

    for f in sorted((SRC / "content/pages").glob("*.html")):
        raw = f.read_text(encoding="utf-8")
        title = re.search(r"<!--title: (.*?)-->", raw).group(1)
        desc = re.search(r"<!--desc: (.*?)-->", raw).group(1)
        body = re.sub(r"<!--.*?-->\n?", "", raw)
        for k in ("owner", "email", "address", "updated"):
            body = body.replace("{" + k + "}", esc(CFG[k]))
        page("/" + f.stem, title, desc, f'<div class="narrow">{body}</div>')

    page("/account", "My Account – Optional Sign-in", "Optional account to sync saved settings and history.", """<div class="narrow" id="account"><h1>My account</h1>
<p>An account is <strong>optional</strong>. It only syncs your saved settings and tool history between devices. Your documents are never stored. There is no password reset yet, so keep your password safe.</p>
<p id="acc-status" class="status" role="status"></p>
<form id="auth" class="tool"><label class="f">Email<input type="email" name="email" required autocomplete="email"></label>
<label class="f">Password (at least 8 characters)<input type="password" name="password" required minlength="8" autocomplete="current-password"></label>
<label class="hp" aria-hidden="true">Leave empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
<button class="btn" value="login">Log in</button><button class="btn alt" value="signup">Create account</button></form>
<div id="profile" hidden><p>Signed in as <strong id="who"></strong></p><button type="button" class="btn alt" id="logout">Log out</button><button type="button" class="btn alt" id="delete">Delete account</button></div>
<h2>Recent activity</h2><ul id="history"></ul><button type="button" class="mini" id="clear">Clear history and saved settings</button></div>""", scripts=[APP], index=False)

    page("/admin", "Review moderation", "Moderation.", """<div class="narrow" id="admin"><h1>Review moderation</h1><label class="f">Admin token<input type="password" id="token" autocomplete="off"></label>
<button type="button" class="btn" id="load">Load reviews</button><p id="admin-msg" role="status"></p><div id="admin-list"></div></div>""", scripts=[APP], index=False)

    page("/404", "Page not found – Luumiya", "Page not found.", f'<h1>Page not found</h1><p>Pick a tool below or go to the <a href="/">home page</a>.</p>{tool_cards()}', index=False)

    urls = "".join(f"<url><loc>{BASE}{p['url']}</loc><lastmod>{CFG['updated']}</lastmod></url>\n" for p in PAGES)
    (DIST / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n', encoding="utf-8")
    (DIST / "robots.txt").write_text(f"User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: {BASE}/sitemap.xml\n")
    index = [{"url": p["url"], "title": p["title"], "desc": p["desc"], "type": p["kind"]} for p in PAGES]
    (DIST / "search-index.js").write_text("window.SEARCH_INDEX=" + json.dumps(index, ensure_ascii=False) + ";\n", encoding="utf-8")

    home_file = DIST / "index.html"
    h = home_file.read_text(encoding="utf-8")
    h = h.replace('<h2 id="tools">', '<label class="f narrow">Search tools and guides<input type="text" id="q" autocomplete="off" placeholder="e.g. compress to 200kb"></label><ul id="q-results"></ul>\n<h2 id="tools">')
    h = h.replace("</body>", '<script src="/search-index.js" defer></script><script src="/js/search.js" defer></script>\n</body>')
    home_file.write_text(h, encoding="utf-8")

    (DIST / "updates.json").write_text(json.dumps(CFG.get("updates", []), ensure_ascii=False), encoding="utf-8")
    (DIST / "favicon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#e11d74"/><path d="M20 14h9v28h17v8H20z" fill="#ffffff"/></svg>')

    headers = ["/*", "  X-Content-Type-Options: nosniff", "  Referrer-Policy: strict-origin-when-cross-origin", "  X-Frame-Options: DENY",
               "  Permissions-Policy: camera=(), microphone=(), geolocation=()"]
    if not ADS:  # AdSense loads from many domains, so the strict policy applies only while ads are off
        headers.append("  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'")
    (DIST / "_headers").write_text("\n".join(headers) + "\n")
    if ADS:
        (DIST / "ads.txt").write_text(f"google.com, {CFG['adsense_client'].replace('ca-', '')}, DIRECT, f08c47fec0942fa0\n")
    print(f"Built {len(PAGES)} indexable pages ({len(TOOLS)} tools, {len(GUIDES)} guides) into dist/")

if __name__ == "__main__":
    build()
