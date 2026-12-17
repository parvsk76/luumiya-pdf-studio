title: How to Reduce PDF Size Without Losing Quality
desc: What can and cannot be shrunk losslessly, and how to create small, sharp PDFs from the start.
tool: compress-pdf
---
"Without losing quality" is a promise that many tools make and few can keep. Some PDFs can be made smaller with no visible or hidden change. Many cannot. Knowing which kind you have saves time and disappointment.

## What is inside a PDF
A PDF is a container. It holds page instructions, text, fonts, images, vector drawings and extra data such as form fields, bookmarks and metadata. In most large files, images take up nearly all the space. Text and line drawings are tiny in comparison.

## Lossless reduction
Lossless methods reorganise the file without changing what you see: packing internal objects more efficiently and compressing data streams. The gain ranges from nothing to a modest saving. A file that was already well optimised will barely change. The [Compress PDF](/compress-pdf) tool tries this step first, and if it meets your target you keep selectable text and sharp vectors.

## Lossy reduction
To go further, image detail has to be given up. There are two levers: resolution, meaning the number of pixels, and quality, meaning how hard the JPG compression works. This tool applies them by turning each page into an image. That is predictable and works on almost any file, but it has real costs: you cannot search or copy text, links stop working, and screen readers cannot read the document. Do not use it for documents where those things matter, such as a manuscript you will publish or a report that must be accessible.

## Make a small file at the source
The best results come from creating the file correctly.

**From a word processor or spreadsheet.** Use the built-in Save as PDF or Export option. Do not print and scan the document. Insert pictures at about the size they will appear, and use the "compress pictures" option if your software has one.

**From a scanner.** A resolution around 200 to 300 DPI is commonly used for text documents. Choose black and white or greyscale when colour carries no information.

**From a phone.** Crop tightly, keep the lighting even and use a scanning mode that flattens the background. A clean white background compresses far better than a shadowed one.

## Other ways to shrink a document
- Remove pages nobody needs with [Reorder Pages](/organize-pdf).
- Send the document in two or three parts using [Split PDF](/split-pdf).
- Share a link from a storage service instead of an attachment, if the recipient accepts that and the access settings are safe.

## How to judge the result
Compare the original and the compressed copy side by side at the same zoom. Check the finest details: decimal points, thin table lines, footnotes and seals. Print one page if the document will be printed, because a file that looks fine on a small screen can look soft on paper.

## A note on repeated compression
Every lossy pass removes a little more detail. Always compress from the original, not from a copy that has already been compressed. Keep the original safe and treat the small version as a disposable copy for sending.

## Privacy
Compression is often needed for exactly the documents you should be careful with: statements, certificates and contracts. Because this tool runs in your browser, the file is not uploaded. It also means the speed depends on your device. A long scanned document may take a minute on an older phone; keep the tab open while it works.

## Which should you choose?
If the file is text based and only slightly too large, try the lossless route and consider trimming pages. If it is a stack of scans and the limit is strict, image based compression is appropriate. If neither gives an acceptable result, ask the recipient whether a larger file or separate parts are possible. A readable document is more useful than a tiny one.

## A short example
Imagine a twelve page proposal exported from a word processor with three large photos, coming to 9 MB. Rasterising it would make the text unsearchable. The better fix is to reduce the three photos inside the original document and export again, which keeps the text crisp. Now imagine a twelve page scanned agreement of the same size. There is no editable source, so image compression is reasonable, or a fresh greyscale scan. Same size, different answer, because the contents differ.

A quick test tells you which kind you have: try selecting a sentence in your PDF viewer. If the words highlight, the file contains real text. If only the whole page highlights or nothing does, it is a picture of a page.

## Common questions
**Why did my file not shrink at all?** It was probably already optimised, or consists of images that are stored efficiently. **Does zipping help?** Usually only a little, since PDF content is already compressed, and many portals do not accept ZIP files. **Does removing pages always reduce size proportionally?** No. Fonts and shared images may remain needed by other pages.
