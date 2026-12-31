#!/usr/bin/env python3
"""Static site build: python3 build.py  ->  dist/"""
import html, json, os, re, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC, DIST = ROOT / "src", ROOT / "dist"
sys.path.insert(0, str(SRC / "content"))
from tools import TOOLS, WHY, TIPS, USES, HOW, SERVER_P2W  # noqa: E402
from icons import svg as icon, HUES, net_svg  # noqa: E402

CFG = json.loads((Path(os.environ["LUUMIYA_SITE"]) if os.environ.get("LUUMIYA_SITE") else ROOT / "site.json").read_text(encoding="utf-8"))
BASE = CFG["url"].rstrip("/")
ADS = bool(CFG["adsense_client"])
SERVER = bool(CFG.get("server_convert"))  # opt-in upload mode for PDF to Word; needs the converter service
# Sitewide privacy wording must stay true when the one upload option is switched on.
EXCEPT = " The only exception is the optional Server mode of PDF to Word, which you have to choose yourself." if SERVER else ""
if SERVER:
    for t in TOOLS:
        if t["id"] == "pdf-to-word":
            t["desc"] = SERVER_P2W["desc"]
            t["intro"] = t["intro"].replace(" All of it runs inside your browser.", SERVER_P2W["intro"])
            t["limits"] = t["limits"] + [SERVER_P2W["limit"]]
            t["faq"] = [SERVER_P2W["faq"]] + [f for f in t["faq"] if "upload" not in f[0].lower()]
    HOW["pdf-to-word"] += SERVER_P2W["how"]
ICON_VER = str(CFG.get("icon_version") or re.sub(r"[^A-Za-z0-9_-]", "", str(CFG.get("updated", "v4"))) or "v4")
ICON_QS = f"?v={ICON_VER}"
esc = lambda s: html.escape(str(s), quote=True)
# Sign-in wording must match what the site really does (site.json: require_login_for_download).
GATE = bool(CFG.get("require_login_for_download"))
ACCOUNT_TEXT = {
 "download_rule": "To download a result, you may be asked to sign in with a free account." if GATE else "Downloads do not currently require an account; signing in is optional.",
 "faq_account": "You can open and use every tool without one. At the moment of download, the site may ask you to sign in with Google or with an email address and password. This is free, and it never uploads your document." if GATE else "No. You can use every tool and download the result without signing in. A free account, with Google or an email address and password, is optional and only syncs your saved settings and tool history. It never uploads your document.",
 "about_principle": "A free account is asked for only when you download a finished file." if GATE else "A free account is optional.",
 "about_account_title": "Why a free account for downloads?" if GATE else "Do you need an account?",
 "about_account_text": "Every tool works without signing in. We ask for a free account only at the moment you download a result. This helps us keep automated abuse away, lets you keep your saved settings on every device, and gives the project a real, if modest, measure of how many people it helps. It does not change where your file lives: it is still created on your device, and we never receive it." if GATE else "No. Every tool works and every result downloads without signing in. A free account is there only for people who want their saved settings and tool history on more than one device. It does not change where your file lives: it is still created on your device, and we never receive it.",
}
BY_SLUG = {t["slug"]: t for t in TOOLS}
CATS = [("all", "All tools"), ("organize", "Organize"), ("optimize", "Optimize"), ("convert", "Convert"), ("edit", "Edit &amp; mark"), ("business", "Business")]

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
    assert meta["tool"] in BY_SLUG, f"{f.name}: unknown tool {meta['tool']}"
    GUIDES[f.stem] = {**meta, "slug": f.stem, "body": body, "words": len(re.findall(r"[A-Za-z0-9][A-Za-z0-9’'.-]*", body))}
for t in TOOLS:
    for g in t["guides"]:
        assert g in GUIDES, f"{t['slug']}: unknown guide {g}"

FOOT_GUIDES = ["compress-pdf-to-200kb-for-online-forms", "resize-photo-signature-for-online-forms", "how-to-merge-pdf-files", "how-to-redact-pdf-safely", "mask-aadhaar-before-sharing"]
PAGES = []
APP = '<script src="/js/app.js" defer></script>'

# ---------- reusable pieces ----------
def logo_svg(uid):
    return (f'<svg viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="{uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b3df5"/><stop offset=".6" stop-color="#c026d3"/><stop offset="1" stop-color="#ff5a3c"/></linearGradient></defs>'
            f'<rect width="40" height="40" rx="11" fill="url(#{uid})"/><path d="M13 9h10l6 6v16H13z" fill="#fff"/><path d="M23 9v6h6" fill="#e6d9ff"/><path d="M17 21h8M17 26h8" stroke="#7c3aed" stroke-width="2" stroke-linecap="round"/></svg>')

def colors(t):
    c1, c2 = HUES[t["id"]]
    return f"--c1:{c1};--c2:{c2}"

def tile(t, size="", live=False):
    return f'<span class="tile {size}{" live" if live else ""}" style="{colors(t)}">{icon(t["id"])}</span>'

def card(t):
    return f'<a class="card rv" href="/{t["slug"]}" style="{colors(t)}">{tile(t)}<span><b>{esc(t["name"])}</b><small>{esc(t["card"])}</small></span></a>'

def tools_grid(items, filt=False):
    return '<ul class="tools-grid">' + "".join(f'<li data-cat="{t["cat"]}">{card(t)}</li>' for t in items) + "</ul>"

def guide_cards(slugs):
    return '<ul class="guide-grid">' + "".join(f'<li><a class="card rv" href="/blog/{s}" style="{colors(BY_SLUG[GUIDES[s]["tool"]])}"><b>{esc(GUIDES[s]["title"])}</b><small>{esc(GUIDES[s]["desc"])}</small></a></li>' for s in slugs) + "</ul>"

def ad():
    """Ad slot: only inside content areas, well below tools and forms. Empty until AdSense is configured."""
    if not (ADS and CFG.get("adsense_slot")):
        return ""
    return (f'<aside class="ad" aria-label="Advertisement"><small>Advertisement</small><ins class="adsbygoogle" style="display:block;min-height:90px" '
            f'data-ad-client="{esc(CFG["adsense_client"])}" data-ad-slot="{esc(CFG["adsense_slot"])}" data-ad-format="auto" data-full-width-responsive="true"></ins>'
            '<script src="/js/ads.js" defer></script></aside>')

def crumbs(*items):
    trail = [("/", "Home"), *items]
    nav = '<nav class="crumbs" aria-label="Breadcrumb">' + " › ".join(f'<a href="{u}">{esc(n)}</a>' for u, n in trail[:-1]) + f" › {esc(trail[-1][1])}</nav>"
    return nav, {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": BASE + u} for i, (u, n) in enumerate(trail)]}

MENU = "".join(f'<a href="/{t["slug"]}">{tile(t, "sm")}{esc(t["name"])}</a>' for t in TOOLS)
NAV = f"""<input type="checkbox" id="navcb" aria-label="Toggle menu"><label class="burger" for="navcb"><i></i></label>
<nav class="main" aria-label="Main"><div class="dd"><button type="button" aria-haspopup="true">Tools ▾</button><div class="menu">{MENU}</div></div>
<a href="/blog">Guides</a><a href="/about">About</a><a href="/account">Account</a>
<button type="button" class="icon-btn" id="theme" aria-label="Switch light or dark mode"><svg class="sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="moon" viewBox="0 0 24 24"><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/></svg></button></nav>"""

def net_cards():
    items = ""
    for n in CFG.get("network", []):
        img = n.get("img") or f'/img/net-{n["icon"]}.jpg'
        host = re.sub(r"^https?://|/$", "", n["url"])
        items += (f'<li><a class="ncard" href="{esc(n["url"])}" target="_blank" rel="noopener" style="--c1:{esc(n["c1"])};--c2:{esc(n["c2"])}">'
                  f'<span class="nshot"><img src="{esc(img)}" width="640" height="360" loading="lazy" decoding="async" alt="Preview of the {esc(n["name"])} home page"><span class="next">External site <i aria-hidden="true">↗</i></span></span>'
                  f'<span class="nic">{net_svg(n["icon"])}</span>'
                  f'<span class="nbody"><small>{esc(n["tag"])} · {esc(host)}</small><b>{esc(n["name"])}</b><span>{esc(n["desc"])}</span><em>Visit {esc(host)} <i aria-hidden="true">↗</i><span class="sr"> (separate website, opens in a new tab)</span></em></span></a></li>')
    return f'<ul class="net-grid">{items}</ul>' if items else ""

def net_strip():
    if not CFG.get("network"):
        return ""
    return f'<section class="wrap netstrip" aria-label="More from Luumiya"><h2>More free tools from Luumiya</h2>{net_cards()}</section>'

def footer():
    tl = "".join(f'<li><a href="/{t["slug"]}">{esc(t["name"])}</a></li>' for t in TOOLS)
    gl = "".join(f'<li><a href="/blog/{s}">{esc(GUIDES[s]["title"].split(" (")[0])}</a></li>' for s in FOOT_GUIDES)
    co = "".join(f'<li><a href="{h}">{n}</a></li>' for h, n in [("/about", "About"), ("/contact", "Contact"), ("/privacy-policy", "Privacy Policy"), ("/terms", "Terms of Service"), ("/disclaimer", "Disclaimer"), ("/faq", "FAQ"), ("/editorial-policy", "Editorial policy"), ("/blog", "All guides"), ("/sitemap", "Sitemap")])
    if ADS:
        co += '<li><button type="button" class="linkish" data-consent>Ad choices</button></li>'
    nl = "".join(f'<li><a href="{esc(n["url"])}" target="_blank" rel="noopener">{esc(n["name"])} <span aria-hidden="true">↗</span><span class="sr"> (separate website, opens in a new tab)</span></a></li>' for n in CFG.get("network", []))
    nl_col = f'<div><h2>Luumiya network</h2><ul>{nl}</ul></div>' if nl else ""
    return f"""<footer class="bottom"><div class="wrap"><div class="fgrid">
<div><a class="logo" href="/">{logo_svg("lg2")}<span>Luumiya</span></a><p>Free PDF and document tools that run inside your browser. Your files are not uploaded.{EXCEPT}</p></div>
<div><h2>Tools</h2><ul>{tl}</ul></div><div><h2>Popular guides</h2><ul>{gl}</ul></div><div><h2>Company</h2><ul>{co}</ul></div>{nl_col}</div>
<p class="fine">© {CFG["updated"][:4]} {esc(CFG["name"])} · Managed by {esc(CFG["owner"])}, {esc(CFG["address"])}. Luumiya is an independent project and is not affiliated with Adobe, Google or any government body. PDF is a trademark of Adobe Inc. Tools are utilities, not legal or tax advice.</p></div></footer>"""

def page(path, title, desc, body, *, scripts=(), schema=(), index=True, ads=False, kind="page"):
    url = BASE + (path if path != "/" else "/")
    head = [f"<title>{esc(title)}</title>", f'<meta name="description" content="{esc(desc)}">', f'<link rel="canonical" href="{url}">',
            f'<meta property="og:title" content="{esc(title)}">', f'<meta property="og:description" content="{esc(desc)}">',
            f'<meta property="og:url" content="{url}">', f'<meta property="og:type" content="{"article" if kind == "guide" else "website"}">',
            f'<meta property="og:site_name" content="{esc(CFG["name"])}">', f'<meta property="og:image" content="{BASE}/og.png{ICON_QS}">',
            '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">',
            '<meta name="twitter:card" content="summary_large_image">', f'<meta name="twitter:image" content="{BASE}/og.png{ICON_QS}">',
            '<meta name="theme-color" content="#5b3df5">', f'<link rel="manifest" href="/manifest.webmanifest{ICON_QS}">',
            f'<link rel="apple-touch-icon" href="/apple-touch-icon.png{ICON_QS}">']
    head.append('<meta name="robots" content="noindex,nofollow">' if not index else '<meta name="robots" content="index,follow,max-image-preview:large">')
    if CFG["google_site_verification"]:
        head.append(f'<meta name="google-site-verification" content="{esc(CFG["google_site_verification"])}">')
    head.append('<meta name="luumiya-gate" content="%d">' % (1 if CFG.get("require_login_for_download") else 0))
    if CFG.get("google_client_id"):
        head.append(f'<meta name="luumiya-google" content="{esc(CFG["google_client_id"])}">')
    if ADS:  # the footer "Ad choices" button is on every page, so it must work on every page
        head.append('<script src="/js/consent.js"></script>')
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
<link rel="icon" href="/icon-192.png{ICON_QS}" type="image/png" sizes="192x192">
<link rel="preload" href="/fonts/plus-jakarta-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/style.css">
<script src="/js/theme.js"></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap"><a class="logo" href="/">{logo_svg("lg1")}<span>Luumiya</span></a>{NAV}</div></header>
<main id="main" class="wrap">
{body}
</main>
{net_strip() if index and path not in ("/", "/about") else ""}
{footer()}
{"".join(scripts)}{"" if APP in scripts else APP}
<script src="/js/site.js" defer></script>
</body>
</html>
"""
    if SERVER and path == "/pdf-to-word":
        doc = doc.replace("<head>", '<head>\n<meta name="luumiya-server" content="1">', 1)
    out = DIST / ("index.html" if path == "/" else path.lstrip("/") + ".html")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(doc, encoding="utf-8")
    if index:
        PAGES.append({"url": path, "title": title, "desc": desc, "kind": kind})


HOME_FAQ = [
 ("Are my files uploaded to your server?", "No. Every PDF and image tool runs inside your browser, on your device. The file is never sent to Luumiya. You can confirm it in your browser's Network tab while a tool runs."),
 ("Is Luumiya really free?", "Yes. The tools and downloads are free, with no watermark. " + ("You can use every tool without an account; a free account (Google or email) is asked for only when you download a result." if GATE else "No account is needed to use a tool or to download the result.") + " The site may show clearly labelled ads to pay for hosting, and ads never receive your files."),
 ("Why do I need to sign in to download?", "It keeps automated abuse away and lets you keep saved settings on every device. Signing in does not upload your file: the result is still created on your device. If sign-in is ever unavailable, downloads simply stay open.") if GATE else
 ("Do I need an account?", "No. Every tool and download works without signing in. A free account is optional and only syncs your saved settings and tool history."),
 ("Can it convert a scanned PDF to Word?", "Yes. The PDF to Word tool reads normal text directly and uses OCR on scanned pages, in English, Hindi or both. OCR can misread characters, so proofread the result. Tables and images are not recreated."),
 ("Can I compress a PDF to 100 KB or 200 KB?", "Yes, within limits. Enter your size limit in KB and the tool looks for the clearest version that fits. Long, image-heavy files may not stay readable at very small sizes, so check the result."),
 ("Does it work on a phone?", "Yes. The tools work in current mobile browsers such as Chrome and Safari. For very large files, a laptop has more memory and is faster."),
 ("Is the signature legally valid?", "The Sign PDF tool adds an image of your signature. It is not a Digital Signature Certificate or Aadhaar eSign. Whether an image signature is accepted depends on the recipient and the type of document, so ask them."),
 ("Why does my compressed or redacted PDF have no selectable text?", "Strong compression and redaction rebuild each page as an image so that hidden content cannot be recovered. The tool pages say when this happens."),
]
USE_CASES = ["Job applications", "Exam and admission forms", "GST invoices", "Rental agreements", "Scholarship documents", "Bank statements", "Resumes", "Passport photos", "Contracts", "School projects", "Receipts and claims"]

def hero_art():
    lines = "<i></i>" * 7
    fl = lambda cls, key: f'<span class="float {cls}">{tile(BY_SLUG[key], "lg", True)}</span>'
    return (f'<div class="stage-art" aria-hidden="true"><div class="sheet s1">{lines}</div><div class="sheet s2">{lines}</div>'
            f'<div class="sheet main"><span class="tag">PDF</span><div class="kb">48 KB<small>Example: 3.2 MB before, shrunk on your device</small></div><div class="bar"><b></b></div>{"<i></i>" * 5}</div>'
            f'{fl("f1", "merge-pdf")}{fl("f2", "compress-pdf")}{fl("f3", "sign-pdf")}{fl("f4", "split-pdf")}<span class="spark p1"></span><span class="spark p2"></span></div>')

def reviews_block():
    return """<section id="reviews" class="block narrow"><h2>What users say</h2><div id="review-list"><p>Loading reviews…</p></div>
<details><summary>Write a review</summary><form id="review-form"><div class="row"><label class="f">Name<input type="text" name="name" required minlength="2" maxlength="40"></label>
<label class="f">Rating<select name="rating" required><option value="">Choose</option><option value="5">5 – Excellent</option><option value="4">4 – Good</option><option value="3">3 – Average</option><option value="2">2 – Poor</option><option value="1">1 – Bad</option></select></label></div>
<label class="f">Your experience<textarea name="body" rows="3" required minlength="15" maxlength="600"></textarea></label>
<div class="hp" aria-hidden="true"><label>Leave empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
<button class="btn">Submit review</button><p id="review-msg" role="status"></p><p><small>Reviews are moderated and shown publicly. No links or private details.</small></p></form></details></section>"""

def build():
    shutil.rmtree(DIST, ignore_errors=True)
    shutil.copytree(SRC / "static", DIST)
    if SERVER:
        q, a = HOME_FAQ[0]
        HOME_FAQ[0] = (q, "No, with one optional exception. The tools run inside your browser. Only PDF to Word offers a Server mode, which uploads your PDF after you choose it and agree, and deletes the temporary file after conversion.")

    # ---------- home ----------
    n = len(TOOLS)
    chips = "".join(f'<button type="button" class="chip" data-cat="{c}" aria-pressed="{"true" if c == "all" else "false"}">{l}</button>' for c, l in CATS)
    marq = "".join(f"<span>{u}</span>" for u in USE_CASES)
    faq = "".join(f"<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>" for q, a in HOME_FAQ)
    home = f"""<section class="hero"><div><span class="eyebrow">Free · Private · Runs in your browser</span>
<h1>PDF tools that <span class="grad-text">never touch your files</span></h1>
<p class="lead">Merge, compress to a KB limit, split, redact, sign, rotate, number pages and convert, right in your browser. Fast on your phone, private by design, and free to use.</p>
<div class="cta-row"><a class="btn" href="#tools">Explore {n} free tools</a><a class="btn alt" href="/compress-pdf">Compress a PDF</a></div>
<ul class="badges"><li>{"No upload by default" if SERVER else "No upload"}</li><li>No watermark</li><li>Works on mobile</li><li>Light &amp; dark mode</li></ul></div>{hero_art()}</section>
<div class="marq" role="group" aria-label="Popular uses"><div>{marq}<span aria-hidden="true"></span>{marq.replace("<span>", '<span aria-hidden="true">')}</div></div>
<section class="block" id="tools"><h2>Choose a tool</h2><label class="f narrow">Search tools and guides<input type="text" id="q" autocomplete="off" placeholder="e.g. compress to 200kb, photo 50kb, merge"></label><ul id="q-results"></ul>
<div class="chips" role="group" aria-label="Filter tools">{chips}</div>{tools_grid(TOOLS)}</section>
<section class="block"><h2>How it works</h2><ol class="steps3"><li class="rv"><b>Pick a tool</b>Open the tool you need. The page loads it into your browser once.</li>
<li class="rv"><b>Choose your file</b>Drop a PDF or image. It is read on your device and is not sent anywhere.</li>
<li class="rv"><b>Download the result</b>Open it, check it, and keep it. Close the tab and nothing stays behind.</li></ol></section>
<section class="block"><div class="panel rv"><span class="eyebrow" style="background:rgba(255,255,255,.14);color:#fff">Privacy you can verify</span><h2>Your documents are yours</h2>
<p>Marksheets, ID copies, salary slips and contracts should not travel to a stranger's server just to be resized or joined. Luumiya sends the <em>tool</em> to you, not your file to us.{EXCEPT}</p>
<div><span class="stat"><b>0 bytes</b><span>uploaded{" in browser mode" if SERVER else " from your files"}</span></span><span class="stat"><b>{n}</b><span>free tools</span></span><span class="stat"><b>₹0</b><span>to use every tool</span></span></div>
<div class="net" aria-hidden="true">POST /upload-your-pdf<br><span class="ok">✔ never happens</span> <span class="cur"></span></div>
<p style="margin-bottom:0"><a href="/privacy-policy">Read the privacy policy</a> · <a href="/about">How Luumiya works</a></p></div></section>
<section class="block"><h2>Made for everyday paperwork</h2><div class="cols"><div><p>Most document jobs are small but urgent: a recruiter wants one file, an exam portal wants a photo under 50 KB, a landlord asks for a copy of an ID, or a client needs an invoice today. Luumiya brings the common tools together in one clean place, with plain instructions and honest limits on every page.</p>
<p>You can <a href="/compress-pdf">compress a PDF to 200 KB</a>, <a href="/merge-pdf">merge PDF files</a> into one, <a href="/redact-pdf">black out private details</a>, <a href="/resize-image">resize a photo and signature to exact pixels and KB</a> or <a href="/invoice-generator">create a GST invoice</a>, without installing anything.</p></div>
<div><p>Each tool is backed by a plain-language guide that explains the common mistakes, such as why simple black boxes do not hide text, or why a signature image is not a digital signature. We would rather tell you what a tool cannot do than let you find out after a rejection.</p>
<p>The site is lightweight and keyboard friendly, and once a tool page has finished loading, the processing itself needs no internet connection.</p></div></div></section>
<section class="block"><h2>Popular guides</h2>{guide_cards(["compress-pdf-to-200kb-for-online-forms", "resize-photo-signature-for-online-forms", "mask-aadhaar-before-sharing", "how-to-merge-pdf-files", "how-to-redact-pdf-safely", "electronic-signature-vs-digital-signature"])}<p><a class="btn alt" href="/blog">All guides →</a></p></section>
<section class="block faq narrow"><h2>Frequently asked questions</h2>{faq}</section>
{ad()}
{reviews_block()}
<section class="block rv"><h2>The Luumiya family</h2><p class="lead">More free, private tools from the same project.</p>{net_cards()}</section>
<section class="block"><div class="cta rv"><h2>Ready when you are</h2><p class="lead" style="margin:0 auto">Pick a tool and finish the job in a minute. Free, private and quick.</p><a class="btn" href="#tools">Start now</a></div></section>"""
    page("/", "Luumiya: Free PDF Tools – Merge, Compress, Sign, No Upload",
         "Free private PDF tools: merge, split, compress to KB, redact, sign, rotate, convert, resize photos and make invoices. Processed in your browser, never uploaded.",
         home, scripts=[APP], ads=True,
         schema=[{"@type": "WebSite", "name": CFG["name"], "url": BASE + "/"},
                 {"@type": "Organization", "name": CFG["name"], "url": BASE + "/", "email": CFG["email"], "logo": BASE + f"/icon-512.png{ICON_QS}"},
                 {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in HOME_FAQ]}])

    # ---------- tool pages ----------
    for t in TOOLS:
        nav, bc = crumbs(("/" + t["slug"], t["name"]))
        li = lambda xs: "".join(f"<li>{esc(x)}</li>" for x in xs)
        more = [x for x in TOOLS if x is not t and x["cat"] == t["cat"]] + [x for x in TOOLS if x is not t and x["cat"] != t["cat"]]
        upload = SERVER and t["id"] == "pdf-to-word"
        private = ("In Browser mode everything runs on your own device and the file is not sent anywhere. In Server mode, which you must choose and agree to, the file is uploaded as described above." if upload else
                   'Everything above runs on your own device. Nothing is sent to Luumiya or to any other server, and you can confirm that in the Network tab of your browser\'s developer tools (see <a href="/blog/browser-based-vs-upload-pdf-tools">how to check</a>).')
        notice = ""
        if t["id"] == "pdf-to-word":
            up = ("<li><strong>Upload disclosure:</strong> Browser mode uploads nothing. Server mode sends your PDF through Cloudflare to our converter, and the temporary file is deleted right after conversion.</li>" if SERVER
                  else "<li><strong>Privacy:</strong> your PDF is converted on your device and is not uploaded.</li>")
            notice = f'''<section class="block narrow" aria-labelledby="before"><h2 id="before">Before you convert</h2><ul>{up}
<li><strong>Copyright:</strong> convert only documents that you own or are allowed to copy and edit. Fonts, images and text stay the property of their owners.</li>
<li><strong>Proofread:</strong> no converter is exact. Compare the Word file with the PDF, especially numbers, names, tables and dates, and test any barcode or QR code before you use it.</li></ul>
<p><a href="/privacy-policy">Privacy policy</a> · <a href="/disclaimer">Disclaimer</a></p></section>'''
        body = f"""{nav}<section class="tool-hero" style="{colors(t)}">{tile(t, "xl", True)}<div><h1>{esc(t["h1"])}</h1><p class="lead">{esc(t["intro"])}</p></div></section>
<ul class="badges"><li>{"No upload in Browser mode" if upload else "Files stay on your device"}</li><li>Free, no watermark</li><li>{"Sign in only to download" if GATE else "No sign-up needed"}</li></ul>
<div class="tool" style="{colors(t)}"><div id="app" data-tool="{t["id"]}"><p>Loading the tool…</p></div><noscript><p>Please enable JavaScript to use this tool.</p></noscript></div>
<p id="presets"></p>
{notice}
<section class="block narrow"><h2>Why use {esc(t["name"])}?</h2><p>{esc(WHY[t["id"]])}</p></section>
<section class="block"><h2>How to use {esc(t["name"])}</h2><ol class="flow">{li(t["steps"])}</ol></section>
<section class="block narrow"><h2>Where {esc(t["name"])} is useful</h2><ul>{li(USES[t["id"]])}</ul></section>
<section class="block narrow"><h2>How {esc(t["name"])} works and {"where your file goes" if upload else "why your file stays private"}</h2><p>{esc(HOW[t["id"]])}</p><p>{private} Speed depends on your phone or computer.</p></section>
<section class="block narrow"><h2>Tips for better results</h2><ul>{li(TIPS[t["id"]])}</ul>
</section>
<div class="cols"><section><h2>Good to know</h2><ul class="good">{li(t["limits"])}</ul></section>
<section class="faq"><h2>Questions</h2>{"".join(f"<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>" for q, a in t["faq"])}<p>Read our <a href="/privacy-policy">privacy policy</a> and <a href="/disclaimer">disclaimer</a>.</p></section></div>
{ad()}
<section class="block"><h2>Related guides</h2>{guide_cards(t["guides"])}</section>
<section class="block"><h2>More free tools</h2>{tools_grid(more[:6])}</section>"""
        libs = ['<script src="/vendor/pdf-lib.min.js"></script>']
        if t["id"] in ("split", "pdf-to-image", "resize-image", "pdf-to-word"):
            libs.append('<script src="/vendor/jszip.min.js"></script>')
        if t["id"] in ("pdf-to-word", "ocr"):
            libs.append('<script src="/vendor/tesseract/tesseract.min.js"></script>')
        page("/" + t["slug"], t["title"], t["desc"], body, ads=True, kind="tool",
             scripts=libs + ['<script type="module" src="/js/tools.js"></script>', APP],
             schema=[{"@type": "WebApplication", "name": t["name"], "url": f'{BASE}/{t["slug"]}', "applicationCategory": "UtilitiesApplication", "operatingSystem": "Any", "browserRequirements": "Requires JavaScript", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "INR"}},
                     bc, {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in t["faq"]]}])

    # ---------- blog ----------
    page("/blog", "PDF Guides and How-Tos – Luumiya Blog", "Practical guides on compressing, merging, redacting, signing and converting PDFs, resizing photos for forms, and invoices.",
         f'<section class="page-hero"><span class="eyebrow">Guides</span><h1>Practical <span class="grad-text">document guides</span></h1><p class="lead">Plain-language help for everyday paperwork, each with a free tool to finish the job.</p></section>{guide_cards(list(GUIDES))}{ad()}', ads=True)

    slugs = list(GUIDES)
    for i, (slug, g) in enumerate(GUIDES.items()):
        nav, bc = crumbs(("/blog", "Guides"), ("/blog/" + slug, g["title"]))
        t = BY_SLUG[g["tool"]]
        same = [s for s in slugs if s != slug and GUIDES[s]["tool"] == g["tool"]]
        related = list(dict.fromkeys(s for s in same + [slugs[(i + k) % len(slugs)] for k in (1, 2, 3, 4)] if s != slug))[:3]
        body = f"""{nav}<article class="prose"><h1>{esc(g["title"])}</h1><p class="lead">{esc(g["desc"])}</p>
<p><small>By {esc(CFG["owner"])} · Updated {CFG["updated"]} · {max(1, round(g["words"] / 200))} min read</small></p>
<a class="card" href="/{t["slug"]}" style="{colors(t)};margin:18px 0">{tile(t, "lg", True)}<span><b>Try it now: {esc(t["name"])}</b><small>{"Free, with a no-upload browser mode." if SERVER and t["id"] == "pdf-to-word" else "Free, and your file is not uploaded."}</small></span></a>
{markdown(g["body"])}</article>
{ad()}
<section class="block"><h2>Read next</h2>{guide_cards(related)}</section>"""
        page("/blog/" + slug, g["title"] + (" | Luumiya" if len(g["title"]) <= 55 else ""), g["desc"], body, ads=True, kind="guide",
             schema=[{"@type": "BlogPosting", "headline": g["title"], "description": g["desc"], "dateModified": CFG["updated"], "image": BASE + f"/og.png{ICON_QS}",
                      "author": {"@type": "Person", "name": CFG["owner"]}, "publisher": {"@type": "Organization", "name": CFG["name"], "logo": {"@type": "ImageObject", "url": BASE + f"/icon-512.png{ICON_QS}"}},
                      "mainEntityOfPage": f"{BASE}/blog/{slug}"}, bc])

    # ---------- content pages ----------
    for f in sorted((SRC / "content/pages").glob("*.html")):
        raw = f.read_text(encoding="utf-8")
        title = re.search(r"<!--title: (.*?)-->", raw).group(1)
        desc = re.search(r"<!--desc: (.*?)-->", raw).group(1)
        body = re.sub(r"<!--.*?-->\n?", "", raw)
        body = body.replace("{network}", net_cards())
        for k, v in ACCOUNT_TEXT.items():
            body = body.replace("{" + k + "}", v)
        for k in ("owner", "email", "address", "updated"):
            body = body.replace("{" + k + "}", esc(CFG[k]))
        heads = re.findall(r"<h2>(.*?)</h2>", body)
        for i, hd in enumerate(heads, 1):
            body = body.replace(f"<h2>{hd}</h2>", f'<h2 id="s{i}">{hd}</h2>', 1)
        if len(heads) >= 5:
            toc_items = "".join(f'<li><a href="#s{i}">{re.sub(r"^\d+\. ", "", hd)}</a></li>' for i, hd in enumerate(heads, 1))
            toc = f'<nav class="toc" aria-label="On this page"><b>On this page</b><ol>{toc_items}</ol></nav>'
            body = body.replace("</p>", "</p>" + toc, 1)
        nav, bc = crumbs(("/" + f.stem, re.sub(r" [–-] .*", "", title)))
        show_ads = f.stem not in ("contact", "privacy-policy", "terms", "disclaimer")  # no ads on forms and legal pages
        page("/" + f.stem, title, desc, f'{nav}<div class="prose">{body}</div>{ad() if show_ads else ""}', ads=show_ads, schema=[bc])

    # ---------- html sitemap ----------
    sm = ("<h2>Tools</h2><ul class=\"sitemap-list\">" + "".join(f'<li><a href="/{t["slug"]}">{esc(t["name"])}</a></li>' for t in TOOLS) + "</ul>"
          "<h2>Guides</h2><ul class=\"sitemap-list\">" + "".join(f'<li><a href="/blog/{s}">{esc(g["title"])}</a></li>' for s, g in GUIDES.items()) + "</ul>"
          "<h2>Company and policies</h2><ul class=\"sitemap-list\">" + "".join(f'<li><a href="{h}">{n}</a></li>' for h, n in [("/about", "About"), ("/contact", "Contact"), ("/privacy-policy", "Privacy Policy"), ("/terms", "Terms of Service"), ("/disclaimer", "Disclaimer"), ("/faq", "FAQ"), ("/editorial-policy", "Editorial policy"), ("/blog", "Guides home"), ("/", "Home")]) + "</ul>")
    page("/sitemap", "Sitemap – All Luumiya Tools and Guides", "A list of every tool, guide and policy page on Luumiya.", f'<div class="prose"><h1>Sitemap</h1><p>Every page on Luumiya in one place.</p>{sm}</div>')

    # ---------- account / admin / 404 ----------
    page("/account", "My Account – Sign in or Create Account", "Sign in with Google or email to sync your saved settings and tool history between devices.", """<div class="prose" id="account"><h1>My account</h1>
<p>A free account syncs your saved settings and tool history between devices. Your documents are never stored or uploaded.</p>
<div id="auth-slot"></div>
<div id="profile" hidden><p>Signed in as <strong id="who"></strong></p><button type="button" class="btn alt" id="logout">Log out</button><button type="button" class="btn alt" id="delete">Delete account</button></div>
<p id="acc-status" class="status" role="status"></p>
<h2>Recent activity</h2><ul id="history"></ul><button type="button" class="mini" id="clear">Clear history and saved settings</button></div>""", scripts=[APP], index=False)
    page("/reset-password", "Reset password – Luumiya", "Choose a new password.", """<div class="prose" id="reset"><h1>Choose a new password</h1>
<form id="reset-form" class="tool"><label class="f">New password<input type="password" name="p1" required minlength="8" autocomplete="new-password"></label>
<label class="f">Repeat new password<input type="password" name="p2" required minlength="8" autocomplete="new-password"></label>
<button class="btn">Save new password</button><p id="reset-msg" class="status" role="status"></p></form></div>""", scripts=[APP], index=False)
    page("/admin", "Review moderation", "Moderation.", """<div class="prose" id="admin"><h1>Review moderation</h1><label class="f">Admin token<input type="password" id="token" autocomplete="off"></label>
<button type="button" class="btn" id="load">Load reviews</button><p id="admin-msg" role="status"></p><div id="admin-list"></div><h2>Contact messages</h2><div id="admin-msgs"></div></div>""", scripts=[APP], index=False)
    page("/404", "Page not found – Luumiya", "Page not found.", f'<section class="page-hero"><h1>Page not found</h1><p class="lead">That page does not exist, but these tools do.</p></section>{tools_grid(TOOLS)}', index=False)

    # ---------- machine files ----------
    urls = "".join(f"<url><loc>{BASE}{p['url']}</loc><lastmod>{CFG['updated']}</lastmod><priority>{'1.0' if p['url'] == '/' else '0.9' if p['kind'] == 'tool' else '0.7' if p['kind'] == 'guide' else '0.4'}</priority></url>\n" for p in PAGES)
    (DIST / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n', encoding="utf-8")
    (DIST / "robots.txt").write_text(
        "User-agent: Mediapartners-Google\nAllow: /\n\n"
        "User-agent: Google-Display-Ads-Bot\nAllow: /\n\n"
        "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\n\n"
        f"Sitemap: {BASE}/sitemap.xml\n",
        encoding="utf-8",
    )
    index = [{"url": p["url"], "title": p["title"], "desc": p["desc"], "type": p["kind"]} for p in PAGES]
    (DIST / "search-index.js").write_text("window.SEARCH_INDEX=" + json.dumps(index, ensure_ascii=False) + ";\n", encoding="utf-8")
    home_file = DIST / "index.html"
    h = home_file.read_text(encoding="utf-8")
    h = h.replace("</body>", '<script src="/search-index.js" defer></script><script src="/js/search.js" defer></script>\n</body>')
    home_file.write_text(h, encoding="utf-8")
    (DIST / "favicon.svg").write_text(logo_svg("lgf").replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1))
    (DIST / "manifest.webmanifest").write_text(json.dumps({
        "name": "Luumiya PDF Tools",
        "short_name": "Luumiya",
        "start_url": "/",
        "display": "standalone",
        "background_color": "#f6f3ff",
        "theme_color": "#5b3df5",
        "icons": [
            {"src": f"/icon-48.png{ICON_QS}", "sizes": "48x48", "type": "image/png", "purpose": "any"},
            {"src": f"/icon-96.png{ICON_QS}", "sizes": "96x96", "type": "image/png", "purpose": "any"},
            {"src": f"/icon-192.png{ICON_QS}", "sizes": "192x192", "type": "image/png", "purpose": "any"},
            {"src": f"/icon-512.png{ICON_QS}", "sizes": "512x512", "type": "image/png", "purpose": "any"},
        ],
    }))

    headers = ["/*", "  X-Content-Type-Options: nosniff", "  Referrer-Policy: strict-origin-when-cross-origin", "  X-Frame-Options: DENY",
               "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
               "  Cross-Origin-Opener-Policy: same-origin-allow-popups",
               "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
               "/fonts/*", "  Cache-Control: public, max-age=31536000, immutable",
               "/favicon.ico", "  Cache-Control: public, max-age=3600, must-revalidate",
               "/favicon.svg", "  Cache-Control: public, max-age=3600, must-revalidate",
               "/icon-*.png", "  Cache-Control: public, max-age=3600, must-revalidate",
               "/apple-touch-icon.png", "  Cache-Control: public, max-age=3600, must-revalidate",
               "/manifest.webmanifest", "  Cache-Control: public, max-age=3600, must-revalidate",
               "/vendor/*", "  Cache-Control: public, max-age=2592000"]
    gc, gs, gi = ("https://accounts.google.com/gsi/client", "https://accounts.google.com/gsi/style", "https://*.googleusercontent.com") if CFG.get("google_client_id") else ("", "", "")
    g = "https://accounts.google.com/gsi/" if CFG.get("google_client_id") else ""
    if not ADS:  # AdSense loads from many domains, so the strict policy applies only while ads are off
        headers.insert(1, f"  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' {gc} https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' {gs}; img-src 'self' data: blob: {gi}; font-src 'self' data:; connect-src 'self' {g} https://cloudflareinsights.com; frame-src {g or chr(39)+'none'+chr(39)}; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'")
    else:  # safe with AdSense: these directives do not limit ad scripts, images or frames
        headers.insert(1, "  Content-Security-Policy: object-src 'none'; base-uri 'self'; frame-ancestors 'none'")
    (DIST / "_headers").write_text("\n".join(headers) + "\n")
    if ADS:
        (DIST / "ads.txt").write_text(f"google.com, {CFG['adsense_client'].replace('ca-', '')}, DIRECT, f08c47fec0942fa0\n")
    print(f"Built {len(PAGES)} indexable pages ({len(TOOLS)} tools, {len(GUIDES)} guides) into dist/")

if __name__ == "__main__":
    build()
