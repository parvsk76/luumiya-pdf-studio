title: Copy Text From a PDF or an Image: Text Extraction vs OCR
desc: Learn when copying works, when you need OCR, and how to get clean text from PDFs, screenshots and photos of printed pages.
tool: ocr
---
Sometimes you only need the words from a document: a paragraph for an email, an address for a form, a table of numbers for a report. There are two ways to get text out of a file, and choosing the right one saves a lot of time.

## Two kinds of PDF
**A text PDF** was made by a program such as Word, a website or an accounting package. The letters are stored as text, with a font and a position. You can select, copy and search them.

**An image PDF** was made by a scanner or a phone camera. It is a photograph of a page. To your computer, there are no letters, only pixels. You cannot select a word, and searching finds nothing.

A quick test: open the PDF and try to highlight one word. If you can, it is a text PDF. If a big block or the whole page is selected, it is an image. Some PDFs are mixed, with a text layer on some pages and pictures on others.

## Method 1: extract the text directly
For a text PDF, use [PDF to Text](/pdf-to-text). It reads the text layer in the same order as the page and gives you a .txt file. This is fast and exact because nothing is guessed. Numbers stay correct, names are not misread, and the file works for any language whose letters are stored correctly.

Problems can happen with old Hindi and other Indian language PDFs that use custom fonts. The text looks right on screen but copies as strange symbols. When that happens, switch to OCR.

## Method 2: OCR
OCR stands for optical character recognition. The program looks at the image, finds lines and words, and decides which letter each shape is. Luumiya's [OCR tool](/ocr) uses the open-source Tesseract engine, which runs inside your browser, so the image is not uploaded. It reads PDFs and JPG, PNG and WebP images, with English, Hindi, or both.

OCR is a good guess, not a copy. It can make mistakes with similar shapes such as 1, l and I, or 0 and O, with blurry or small print, with stamps over text, with handwriting and with decorative fonts. It is slower than direct extraction, and the result needs proofreading.

## Getting better OCR results
1. **Start with a better image.** A sharp, straight, evenly lit photograph makes a bigger difference than any setting. See [how to scan documents with a phone](/blog/how-to-scan-documents-with-phone).
2. **Choose the right language.** If the page has Hindi and English, choose both. Using English only on Hindi text gives meaningless output.
3. **Crop and straighten.** Remove desk, fingers and shadows. A tilted page reads worse.
4. **Use enough resolution.** Text should be at least about 20 pixels tall. For a PDF scan, 200 to 300 dpi is a good range.
5. **Read one page at a time** when a document is long, so that you can check the first page before spending time on the rest.
6. **Avoid heavy compression.** Over-compressed images have blocky edges around letters that confuse OCR.

The longer guide on [OCR tips for English and Hindi](/blog/ocr-tips-english-hindi-scans) goes into more detail.

## Proofreading what you get
- Compare numbers, dates, names and amounts with the original.
- Look for broken words and wrong line breaks, which are common at the end of lines.
- Check each heading and each list item.
- Expect problems in tables. OCR reads cells in order, but the columns may be lost. If you need the table, use [PDF to Word](/pdf-to-word) and check the Word table.

## Screenshots and photos
For a screenshot of a web page or an app, choose the image in the OCR tool. Zoom in before taking the screenshot so that the text is larger. A photograph of a book page needs a flat page and even light. For a photograph of a sign or a label, crop tightly.

## Which one should you use? A quick summary
- Text PDF, normal language: use PDF to Text. It is quick and exact.
- Scan, photo or screenshot: use OCR.
- Text PDF that copies as strange symbols: use OCR on the page image.
- You need the layout, not just the words: use PDF to Word.
- You only need a few words from a picture: take a clear crop and run OCR on that crop only, which is faster and usually more accurate than reading the whole page.

## Privacy
Documents that need text extraction are often private: a bank letter, a medical report or an identity card. Because the work happens in your browser, nothing is sent to a server. If you must share the text, remove the private parts first, and if you must share the image, cover private details with the [redact tool](/redact-pdf).

## Summary
Try direct text extraction first and use OCR only for images and broken fonts. Give OCR a clean image and the right language, then check the numbers. A few minutes of preparation saves much more time in correction.
