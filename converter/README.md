# PDF to Word converter service (optional)

The site works fully without this. Deploy it only if you want the opt-in **Server mode**.
Cloudflare Pages cannot run Python or LibreOffice, so this runs on a separate container host or VPS.

## Deploy
1. Build and run:

       docker build -t luumiya-converter .
       docker run -p 8080:8080 --read-only --tmpfs /tmp:size=512m --memory=1g \
         -e CONVERTER_TOKEN=<32+ random characters> -e SOURCE_URL=<public link to this code> luumiya-converter

2. Serve it over **HTTPS** (the site refuses plain HTTP except on localhost).
3. Cloudflare Pages > Settings > Variables and Secrets: add `CONVERTER_URL` (for example `https://convert.example.com`) and the secret `CONVERTER_TOKEN` (same value).
4. In `site.json` set `"server_convert": true`, build and deploy. This adds the upload disclosures to the site.

Settings: `MAX_MB` (20; the site function also caps at 20), `MAX_PAGES` (100), `CONVERT_TIMEOUT` (90 seconds per engine), `MAX_JOBS` (2).

## Privacy
- The PDF is written only to a per-request temporary folder, which is deleted before the reply is sent, including after errors and timeouts.
- `--tmpfs /tmp` keeps those files in memory. If the process is killed mid-conversion, restarting the container clears them.
- Do not add request-body logging, and check what your host and any reverse proxy log or buffer.

## Licences (read before you deploy)
| Component | Licence |
|---|---|
| pdf2docx | MIT (no longer actively maintained by Artifex) |
| PyMuPDF / MuPDF (needed by pdf2docx) | **AGPL-3.0** or commercial |
| LibreOffice | MPL-2.0 |
| Flask / Gunicorn | BSD-3-Clause / MIT |

Because of PyMuPDF, offering this service over a network brings AGPL obligations: publish the complete source of this service and set `SOURCE_URL`, or buy a commercial licence. This is not legal advice.
No iLovePDF or Solid Documents code or assets are used.

## Engines
`auto` tries pdf2docx first and falls back to LibreOffice. In testing, pdf2docx failed on a page with vector charts, barcodes and a table, so the fallback matters. LibreOffice output keeps positions with text boxes, which is harder to edit.
