title: How to Convert PDF to Word and Keep the Formatting
desc: What survives a PDF to Word conversion, what does not, and how to get a clean editable file for letters, reports, tables and scans.
tool: pdf-to-word
---
A PDF is a picture of a page that happens to contain text. A Word file is a flowing document that can be edited. Turning one into the other is not a simple copy, because the PDF has no idea where a paragraph starts or where a table is. The converter has to work that out from the position of every word. Knowing how that guess is made helps you get a better result and fix the few things that go wrong.

## What a good conversion should keep
- **Page size and margins.** An A4 page should stay A4, and a landscape page should stay landscape.
- **Headings and fonts.** Large bold lines should look like headings, and bold and italic words should stay bold and italic.
- **Alignment.** Centred titles, right-aligned dates and justified paragraphs should look the same.
- **Lists.** Bullets and numbers should stay at the start of the line with the text indented after them.
- **Tables.** Rows and columns should become a real Word table that you can edit.
- **Pictures.** Logos and photographs should sit in about the same place.

## How the conversion works
For a PDF made on a computer, every piece of text has an exact position and a font. The converter groups pieces on the same baseline into lines, joins lines into paragraphs when the spacing and line endings suggest a normal wrap, and starts a new paragraph when the gap grows, the indent changes or a bullet appears. Where several short pieces of text line up in columns on consecutive lines, it builds a table. Where a page has two long columns of text with a clear gap between them, it builds two side-by-side columns.

For a scanned PDF, there is no text at all, only a photograph of the page. The converter first runs OCR, which reads the letters from the image and gives each word a position, and then uses the same layout steps. The result is only as good as the scan.

## Before you convert
1. **Check if the PDF is a scan.** Try to select a word with your mouse. If you can, it contains real text. If the whole page is highlighted as one block, it is a picture.
2. **Pick the language.** For Hindi or mixed Hindi and English pages, choose Hindi + English. The wrong language gives poor OCR.
3. **Choose the Word output.** "Exact look" is best when the document must look the same as the PDF. "Easy editing" gives real Word tables and paragraphs. "Continuous text" is better when you plan to rewrite most of it.
4. **Use a page range** for long files so that you can check the first pages before converting everything.

## Fixing the common problems
**Lines break in the wrong place.** Word and the PDF use different font metrics, so a line can wrap a few words earlier or later. If the font in the PDF is not installed on your computer, Word replaces it with a similar one. Install the font or choose another one for the whole document.

**A table looks like tabbed text.** The converter needs at least two rows with several columns that line up. A table with a single row, or one with columns that touch, can come out as one line with tab stops. Select the text and use Insert, Table, Convert Text to Table in Word.

**Some words contain strange characters.** Old PDFs sometimes use a custom font where the letter "a" is stored as a different code. The text looks right on screen but copies as nonsense. Set the reading mode to OCR so that the page image is read instead.

**Hindi letters are broken apart.** Some Hindi PDFs store matras and half letters as separate pieces. Use OCR mode with Hindi + English, and proofread the result.

**Something looks different from the PDF.** Text colours, shaded table cells, borders, lines and pictures are carried over. Gradients, round or slanted shapes and text that sits on top of a picture are not, so check those parts and fix them in Word.

**A picture is missing.** In Easy editing mode, large background images that cover the whole page are left out on purpose, because they would hide the text. Small and medium pictures are kept.

## Scanned documents: how to get a better result
OCR works best on sharp, straight, evenly lit pages. If you are scanning yourself, put the page flat, scan at 200 to 300 dpi in black and white or greyscale, and keep the edges visible. Our guide on [scanning documents with a phone](/blog/how-to-scan-documents-with-phone) lists the steps, and the [OCR tips for English and Hindi](/blog/ocr-tips-english-hindi-scans) explain what to do with poor quality scans.

## Proofreading checklist
Conversion is never perfect, so spend two minutes checking:
- Names, dates, amounts, phone numbers and identity numbers against the original. OCR can confuse 1 and 7, 0 and O, and 5 and S.
- The first and last line of every page, which are the places where text is most often split.
- Every table: the number of rows and columns, and the totals.
- Headers and footers such as page numbers that may have moved into the body text.
- The page count. If the Word file has more pages than the PDF, a font change has pushed text onto the next page.

## When not to convert
If you only need to fix a word or add a signature, converting is more work than needed. You can [sign the PDF directly](/sign-pdf), cover details with the [redact tool](/redact-pdf), or copy the text with [PDF to Text](/pdf-to-text). If you need a file that cannot be edited by the receiver, send a PDF, not a Word file. Our guide on [PDF or Word: which to send](/blog/pdf-or-word-which-to-send) explains how to decide.

## Privacy
The conversion runs in your browser, and the file is never uploaded. This matters for contracts, bank statements and identity documents. On a shared computer, close the tab and delete the downloaded file when you finish.

## Summary
Choose the right language, convert, and then proofread. Expect normal letters, reports and invoices to look very close to the original, and expect brochures and scans to need a little tidying. If a result looks wrong, change the reading mode or the layout option and try again; it takes only a few seconds, and nothing leaves your device.
