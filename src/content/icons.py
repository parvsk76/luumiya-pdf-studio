"""Original line icons (24x24). Parts with class a/b move on hover or when the icon is "live"."""
DOC = '<path d="M6 3h9l3 3v15H6z"/><path d="M15 3v3h3"/>'
ICONS = {
 "merge": '<g class="a" style="--ax:2px;--ay:1.5px"><path d="M3.5 4.5h9v10h-9z"/></g><g class="b" style="--ax:-2px;--ay:-1.5px"><path d="M11.5 9.5h9v10h-9z"/></g>',
 "split": '<g class="a" style="--ay:-2px"><path d="M4.5 3.5h15v7.5h-15z"/></g><g class="b" style="--ay:2px"><path d="M4.5 13h15v7.5h-15z"/></g><path d="M3 12h18" stroke-dasharray="2 2.5" opacity=".85"/>',
 "organize": '<path d="M13 4h7v7h-7z"/><path d="M4 13h7v7H4z"/><g class="a" style="--ar:14deg"><path d="M4 4h7v7H4z"/></g><g class="b" style="--ar:-14deg"><path d="M13 13h7v7h-7z"/></g>',
 "compress": '<path d="M6 12h12"/><g class="a" style="--ay:2px"><path d="M12 3v5M9.5 5.8 12 8.3l2.5-2.5"/></g><g class="b" style="--ay:-2px"><path d="M12 21v-5M9.5 18.2 12 15.7l2.5 2.5"/></g>',
 "redact": DOC + '<path d="M9 8h4"/><g class="a" style="--ax:1.2px"><rect x="8.5" y="11" width="7" height="3.2" rx=".6" fill="currentColor"/></g><g class="b" style="--ax:-1.5px"><path d="M9 17h6"/></g>',
 "sign": '<path d="M4 20.5h16"/><path class="draw" pathLength="1" d="M4 16c2.5-6 4-7 5-4s2 3 3.5 0 2-3 3.5-1.2"/><g class="a" style="--ax:-1px;--ay:1px;--ar:-6deg"><path d="m16.5 4.5 3 3-6.5 6.5-3.4.4.4-3.4z"/></g>',
 "pdf-to-image": '<path d="M3.5 4.5h17v15h-17z"/><path d="m3.5 16 5-5 4 4 3-3 5 5"/><g class="a" style="--ay:-1.6px"><circle cx="16.5" cy="9" r="1.8"/></g>',
 "image-to-pdf": DOC + '<g class="a" style="--ay:-1.2px"><path d="m8.5 17 2.5-3 2 2 1.5-1.5 2 2.5"/></g><g class="b" style="--ax:1.5px"><circle cx="10" cy="10" r="1.4"/></g>',
 "watermark": DOC + '<g class="a" style="--ay:-1.6px"><path d="M12 9c2.2 2.8 3.2 4.2 3.2 5.7a3.2 3.2 0 0 1-6.4 0C8.8 13.2 9.8 11.8 12 9z"/></g>',
 "invoice": '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><g class="a" style="--ax:1.6px"><path d="M9 8h6"/></g><g class="b" style="--ax:-1.6px"><path d="M9 12h6"/></g><path d="M9 16h3"/>',
 "rotate": '<path d="M19.5 3.5v4h-4"/><g class="a" style="--ar:120deg"><path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5"/></g>',
 "pagenumbers": DOC + '<path d="M9 8h6M9 11h4"/><g class="a" style="--ay:-1.4px"><path d="M10 15.5V19M13.5 15.5V19M9 16.8h5.5M9 18.2h5.5"/></g>',
 "pdf-to-text": DOC + '<g class="a" style="--ay:1.2px"><path d="M9 9h6M12 9v7"/></g><path d="M9.5 19h5" opacity=".8"/>',
 "ocr": '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3"/><path d="M8 9h8M8 15h5" opacity=".9"/><g class="a" style="--ay:2.6px"><path d="M6 12h12"/></g>',
 "pdf-to-word": DOC + '<g class="a" style="--ay:-1.2px"><path d="m8.6 10.5 1.4 5.5 2-4.6 2 4.6 1.4-5.5"/></g>',
 "resize-image": '<path d="M4.5 4.5h15v15h-15z"/><g class="a" style="--ax:1.6px;--ay:-1.6px"><path d="m14 10 4-4M15 6h3v3"/></g><g class="b" style="--ax:-1.6px;--ay:1.6px"><path d="m10 14-4 4M9 18H6v-3"/></g>',
}
# gradient pair for each tool's colour tile
HUES = {
 "merge": ("#6a4cff", "#b04cff"), "split": ("#ff3d81", "#ff7a59"), "organize": ("#f59e0b", "#f97316"),
 "compress": ("#0ea371", "#2bd9a8"), "redact": ("#2a2447", "#6b55b5"), "sign": ("#2563eb", "#38bdf8"),
 "pdf-to-image": ("#e11d74", "#f59e0b"), "image-to-pdf": ("#0891b2", "#67e8f9"), "watermark": ("#7c3aed", "#22d3ee"),
 "invoice": ("#e11d48", "#fb923c"), "rotate": ("#3b82f6", "#8b5cf6"), "pagenumbers": ("#db2777", "#f59e0b"),
 "pdf-to-text": ("#059669", "#84cc16"), "ocr": ("#f97316", "#e11d48"), "pdf-to-word": ("#1e40af", "#60a5fa"), "resize-image": ("#0891b2", "#6366f1"),
}
def svg(key, cls=""):
    return f'<svg viewBox="0 0 24 24" class="ic ic-{key} {cls}" aria-hidden="true" focusable="false">{ICONS[key]}</svg>'

# Small original icons for the other Luumiya sites (cards in the network section).
NET_ICONS = {
 "studio": '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><g class="a" style="--ay:-1.5px"><path d="M18.5 15v4M16.5 17h4"/></g><g class="b" style="--ax:1.5px"><path d="M5 16v3M3.5 17.5h3"/></g>',
 "finance": '<path d="M4 20h16"/><g class="a" style="--ay:-1.5px"><path d="M6 16v-4M10 16V9M14 16v-6M18 16V6"/></g><g class="b" style="--ax:1.5px"><path d="m5 8 4-3 3 2 6-4"/></g>',
 "default": '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 2.4 3.5 5 3.5 8s-1 5.6-3.5 8c-2.5-2.4-3.5-5-3.5-8s1-5.6 3.5-8z"/>',
}
def net_svg(key):
    return f'<svg viewBox="0 0 24 24" class="ic" aria-hidden="true" focusable="false">{NET_ICONS.get(key, NET_ICONS["default"])}</svg>'
