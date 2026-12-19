"""Internal duplicate-text checker: reports sentences repeated across many pages."""
import re, sys, collections, pathlib, html
d = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "dist")
cnt = collections.defaultdict(set)
for f in d.glob("*.html"):
    t = f.read_text(errors="ignore")
    m = re.search(r"<main.*?</main>", t, re.S)
    t = m.group(0) if m else t
    t = re.sub(r"<(script|style).*?</\1>", " ", t, flags=re.S)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    for s in re.split(r"(?<=[.!?])\s+", re.sub(r"\s+", " ", t)):
        if len(s) > 60:
            cnt[s].add(f.name)
bad = sorted(((len(v), s) for s, v in cnt.items() if len(v) > 3), reverse=True)
for n, s in bad[:25]:
    print(n, s[:130])
print("repeated sentences (>3 pages):", len(bad))
