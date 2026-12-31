# Luumiya – private PDF tools (luumiya.com)

Static site. File processing happens in the visitor's browser. The one optional exception is PDF to Word "Server mode" (off by default): see `converter/README.md`. Python standard library only; no npm install needed to build.

## 1. Git पर डालें
इस folder के अंदर की सारी files (`.github` और `.gitignore` समेत) repo के root में रखें:

    git init
    git add .
    git commit -m "Luumiya PDF tools"
    git branch -M main
    git remote add origin https://github.com/<username>/<repo>.git
    git push -u origin main

## 2. Cloudflare Pages (सबसे आसान तरीका)
Cloudflare dashboard → Workers & Pages → Create → **Pages** → Connect to Git → अपना repo चुनें।

| Setting | Value |
|---|---|
| Production branch | `main` |
| Framework preset | None |
| Build command | `python3 build.py && python3 audit.py` |
| Build output directory | `dist` |
| Root directory | खाली |

Deploy के बाद: Custom domains → `luumiya.com` जोड़ें। `www` भी जोड़ें तो उसे `luumiya.com` पर redirect करें।
`finance.luumiya.com` अलग subdomain है; DNS बदलते समय उसका record न हटाएँ।

**एक ही deploy तरीका रखें।** अगर Git connect किया है तो GitHub में Cloudflare secrets न डालें (workflow तब सिर्फ build + audit करेगा)।
GitHub Actions से deploy करना हो तो Git connect न करें; `luumiya` नाम का Direct Upload Pages project बनाएँ और secrets `CLOUDFLARE_API_TOKEN` (Pages: Edit) व `CLOUDFLARE_ACCOUNT_ID` डालें।

## 3. Login और reviews चालू करें (optional, free tier)
इसके बिना सारे PDF tools चलते हैं; reviews section अपने-आप छिप जाता है।

1. Storage & Databases → D1 → database बनाएँ (`luumiya`)।
2. उसके Console में `schema.sql` का पूरा text चलाएँ।
3. Pages project → Settings → Bindings → D1 database, variable name **`DB`**।
4. Settings → Variables and Secrets → Secret **`ADMIN_TOKEN`** (कम से कम 30 random characters)।
5. दोबारा deploy करें।

Reviews approve करने के लिए `https://luumiya.com/admin` खोलें और token डालें।

## 4. AdSense और Search Console (`site.json`)
- `google_site_verification`: Search Console का meta code। फिर `https://luumiya.com/sitemap.xml` submit करें।
- `adsense_client` (`ca-pub-…`) और `adsense_slot`: approval के बाद भरें। इससे ad code, `ads.txt` और ad slot बनते हैं।
- AdSense में Privacy & messaging से consent message चालू करें (EEA/UK visitors के लिए ज़रूरी)।
- Ads चालू होने पर strict Content-Security-Policy हट जाती है, क्योंकि AdSense कई domains से load होता है। Auto ads बंद रखें, वरना Google buttons के पास भी ad डाल सकता है।

## 5. Edit और local test
    python3 build.py && python3 audit.py
    node tests/server.mjs        # http://localhost:8788  (Node 22+)
    node tests/e2e.cjs           # दूसरे terminal में; Playwright चाहिए

- नया guide: `src/content/guides/` में `.md` (800–1200 words; audit 10–16 guides मानता है)।
- नया tool: `src/content/tools.py` (TOOLS, WHY, TIPS), icon `src/content/icons.py`, और code `src/static/js/tools.js` में।
- Brand बदलें तो `python3 scripts/make_assets.py` से og.png और icons दोबारा बनाएँ (Playwright चाहिए)।
- Tool page text: `src/content/tools.py`। Policy pages: `src/content/pages/`।
- कुछ बदलें तो `site.json` में `updated` date भी बदलें।

## ध्यान रखें
- Contact और Privacy pages पर `site.json` वाला email और address **public** दिखेगा।
- Policy pages सामान्य drafts हैं, कानूनी सलाह नहीं; publish करने से पहले पढ़ लें।
- Accounts में email verification और password reset नहीं है।
- `src/static/vendor/` में pdf-lib, pdf.js 4.10 और JSZip, और `src/static/fonts/` में Plus Jakarta Sans (OFL) अपने licences के साथ हैं। सारे icons इसी project के लिए बनाए गए हैं, कोई बाहरी image या brand logo नहीं है।
- AdSense चालू करने से पहले Privacy Policy, About, Contact और Terms एक बार पढ़कर अपनी स्थिति के हिसाब से जाँच लें।

---

## v3 mein naya kya hai / What's new in v3

**Naye tools:** OCR (scanned PDF/image se text) aur PDF to Word (text PDF + scanned PDF dono). Dono free open-source Tesseract se browser me chalte hain; koi paid API ya Java/Python server nahi chahiye (Cloudflare Pages static hosting hai, isliye sab kuch browser me hota hai). OCR ek baar me 40 page tak.

**Redact PDF:** 8 mask styles (solid black, silver scratch card, checker, diagonal stripes, mosaic, colour blocks, white, custom colour). Ctrl+Z / Ctrl+Y / Ctrl+C / Ctrl+V / Ctrl+X, Delete, arrow keys; mask ko move aur resize kar sakte hain.

**Sign PDF:** 14 free handwriting fonts (4 Hindi + English), ink colour, size, tilt, line, date, drag-and-drop placement, "sab pages par" option, upload ki hui image ka white background hataana.

**Watermark:** font, colour picker, size aur angle.

**Sub-domain network:** `site.json` ke `network` list me naya site add karo, build.py footer, har page ki cards strip, home aur About ke cards apne aap bana deta hai (cards khud adjust hote hain).

### Sign-in aur download gate
`site.json`: `"require_login_for_download": true` rakhoge to download ke waqt free account (Google ya email) maangega. `false` karoge to band. Gate client-side hai (soft gate): API na chale to downloads khule rehte hain.

### Cloudflare me ek baar setup
1. D1 me naya `schema.sql` dobara run karo (resets aur messages tables add hui hain).
2. Pages > Settings > Environment variables: `ADMIN_TOKEN`, `GOOGLE_CLIENT_ID`, `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO` (optional: `GOOGLE_JWKS_URL`).
3. Google Cloud Console > Credentials > OAuth client (Web). Authorized JavaScript origin: `https://luumiya.com`. Wahi client ID `site.json` ke `google_client_id` me bhi daalo, phir build karo.
4. Resend (free tier) me domain verify karo; bina iske forgot-password email aur contact email nahi jayegi (contact message phir bhi `/admin` me dikhega).

### Tests
`python3 build.py && python3 audit.py && node tests/server.mjs` (alag terminal) phir `node tests/e2e.cjs` aur `node tests/e2e2.cjs` (e2e2 ke liye server fresh restart karo).

### Tests ke liye alag config
`LUUMIYA_SITE=tests/site.test.json python3 build.py` se test build banta hai (Google ID khali, download login ON). Asli deploy ke liye bas `python3 build.py`.

## v3.2 — AdSense-safe update (Hinglish notes)

- **Consent banner** (`src/static/js/consent.js`): jab tak visitor "Allow personalised ads" na chune, non-personalised ads hi chalte hain. Footer ka "Ad choices" button dobara khol deta hai. Banner sirf tab aata hai jab `site.json` me `adsense_client` bhara ho.
- **Google CMP zaroor on karein**: AdSense account → Privacy & messaging → EEA/UK/Switzerland ka consent message publish karein. Ye hamari site se nahi ho sakta.
- **Ads nahi dikhte**: contact, privacy-policy, terms, disclaimer, account/admin pages par.
- **Naye pages**: `/faq`, `/editorial-policy`. **Naye 8 guides** (ab total 24).
- Tool pages par repeat text hataya; har tool ke liye alag "Where it is useful" aur "How it works" sections (`USES`, `HOW` in `src/content/tools.py`).
- `scripts/dupcheck.py dist` — pages ke beech repeated sentences check karta hai.
- Test config: `LUUMIYA_SITE=tests/site.test.json python3 build.py`; ads wala test: `tests/site.ads.json`.

## v3.3 — PDF to Word, network cards, CSP (Hinglish notes)

- **PDF→Word**: ab PDF ke *rectangles aur lines* se table ka grid banta hai. Cell ka background colour, borders, heading ke neeche ki lines, signature lines, logo/images aur text ka colour Word me aate hain (Chrome/Word/Canva se bani PDFs par best). `pdfShapes`, `rectTables`, `colourRuns` in `src/static/js/tools.js`. Gradient, gol/tirchi shapes aur picture ke upar ka text abhi nahi aate.
- **Studio / Finance cards**: har card me site ka preview (`src/static/img/net-studio.jpg`, `net-finance.jpg`), "External site ↗" label, `target="_blank" rel="noopener"`, footer links bhi naye tab me. Alag image chahiye to `site.json` ke network item me `"img": "/img/xyz.jpg"` jod dein.
- **Best Practices (console error)**: Cloudflare Web Analytics ka `beacon.min.js` CSP se block ho raha tha. CSP me `static.cloudflareinsights.com` (script) aur `cloudflareinsights.com` (connect) allow kiya.
