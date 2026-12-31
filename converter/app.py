#!/usr/bin/env python3
"""Luumiya PDF to Word converter service (opt-in server mode).

Only the site's /api/pdf-to-word function should call this, with a shared token.
Each request gets its own temporary folder, which is deleted before the reply is sent.
No file names or file contents are logged.
"""
import hmac, os, shutil, signal, subprocess, sys, tempfile, threading
from pathlib import Path

from flask import Flask, Response, jsonify, request

TOKEN = os.environ.get("CONVERTER_TOKEN", "")
MAX_BYTES = int(os.environ.get("MAX_MB", "20")) * 1024 * 1024
MAX_PAGES = int(os.environ.get("MAX_PAGES", "100"))
TIMEOUT = int(os.environ.get("CONVERT_TIMEOUT", "90"))
SOURCE_URL = os.environ.get("SOURCE_URL", "")  # public link to this code (AGPL, see README.md)
SLOTS = threading.BoundedSemaphore(int(os.environ.get("MAX_JOBS", "2")))
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
EXIT = {3: (422, "This PDF is password protected. Please unlock it first."),
        4: (413, f"Server mode accepts at most {MAX_PAGES} pages."),
        5: (422, "This looks like a scanned PDF. Use Browser mode, which has OCR.")}


class Fail(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


def inspect(src):
    """Reject files that neither engine should receive."""
    import fitz  # PyMuPDF
    with fitz.open(src) as doc:
        if doc.needs_pass:
            return 3
        if doc.page_count > MAX_PAGES:
            return 4
        if not any(page.get_text().strip() for page in doc):
            return 5
    return 0


def worker(src, dst):
    """Runs in a child process, so that a hung or crashing conversion can be killed."""
    from pdf2docx import Converter
    cv = Converter(src)
    try:
        # fail instead of silently leaving a page out; "auto" then falls back to LibreOffice
        cv.convert(dst, multi_processing=False, ignore_page_error=False)
    finally:
        cv.close()


def run(cmd, timeout, env=None):
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env, start_new_session=True)
    try:
        return proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Fail(504, "The conversion took too long. Try a smaller file or Browser mode.")
    finally:
        try:
            os.killpg(proc.pid, signal.SIGKILL)  # also removes LibreOffice child processes
        except (ProcessLookupError, PermissionError):
            pass
        proc.wait()


def with_pdf2docx(src, work):
    out = work / "pdf2docx.docx"
    code = run([sys.executable, str(Path(__file__).resolve()), "--worker", str(src), str(out)], TIMEOUT)
    return out if code == 0 and out.is_file() else None


def with_libreoffice(src, work):
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        return None
    outdir = work / "lo"
    outdir.mkdir()
    env = {"PATH": os.environ.get("PATH", ""), "HOME": str(work), "TMPDIR": str(work), "LANG": "C.UTF-8"}
    code = run([soffice, f"-env:UserInstallation={(work / 'profile').as_uri()}", "--headless", "--norestore",
                "--infilter=writer_pdf_import", "--convert-to", "docx:MS Word 2007 XML", "--outdir", str(outdir), str(src)], TIMEOUT, env)
    out = outdir / (src.stem + ".docx")
    return out if code == 0 and out.is_file() else None


ENGINES = {"pdf2docx": [with_pdf2docx], "libreoffice": [with_libreoffice], "auto": [with_pdf2docx, with_libreoffice]}


def convert(data, engine):
    with tempfile.TemporaryDirectory(prefix="luu-") as tmp:  # removed on success and on every error
        work = Path(tmp)
        src = work / "input.pdf"
        src.write_bytes(data)
        code = run([sys.executable, str(Path(__file__).resolve()), "--inspect", str(src)], 30)
        if code:
            raise Fail(*EXIT.get(code, (422, "Could not read that PDF.")))
        for fn in ENGINES[engine]:
            try:
                out = fn(src, work)
            except Fail:
                if fn is ENGINES[engine][-1]:
                    raise
                continue
            if out:
                return out.read_bytes(), fn.__name__.removeprefix("with_")
    raise Fail(422, "The server could not convert this PDF. Try Browser mode.")


app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_BYTES


@app.after_request
def harden(res):
    res.headers["Cache-Control"] = "no-store"
    res.headers["X-Content-Type-Options"] = "nosniff"
    return res


@app.errorhandler(413)
def too_large(_):
    return jsonify(error=f"Server mode accepts files up to {MAX_BYTES // 1048576} MB."), 413


@app.get("/health")
def health():
    return jsonify(ok=True, source=SOURCE_URL or None)


@app.post("/convert")
def handle():
    given = request.headers.get("authorization", "")
    if not TOKEN or not hmac.compare_digest(given.encode(), f"Bearer {TOKEN}".encode()):
        return jsonify(error="Not allowed."), 401
    engine = request.args.get("engine", "auto")
    if engine not in ENGINES:
        return jsonify(error="Unknown engine."), 400
    if not SLOTS.acquire(blocking=False):
        return jsonify(error="The server is busy. Try again shortly, or use Browser mode."), 429
    try:
        # The raw request body is read into memory, so the web framework writes no upload file of its own.
        data = request.get_data(cache=False)
        if not data.startswith(b"%PDF-"):
            return jsonify(error="Send a PDF file."), 415
        body, used = convert(data, engine)
        return Response(body, mimetype=DOCX, headers={"X-Engine": used})
    except Fail as e:
        return jsonify(error=e.message), e.status
    finally:
        SLOTS.release()


if __name__ == "__main__":
    if sys.argv[1:2] == ["--inspect"]:
        sys.exit(inspect(sys.argv[2]))
    if sys.argv[1:2] == ["--worker"]:
        worker(sys.argv[2], sys.argv[3])
        sys.exit(0)
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "8080")))
