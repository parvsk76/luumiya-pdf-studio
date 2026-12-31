title: How to Convert a Scanned PDF to a Word File for Free
desc: Turn scanned and text PDFs into editable Word documents with open-source OCR, and know what to fix afterwards.
tool: pdf-to-word
---
Almost everyone has met this problem: an old agreement, a printed circular or a college form arrives as a PDF, and you need to change a few lines. You try to select the text and nothing highlights, because the file is only a picture of a page. Retyping a long document is slow and invites mistakes. A PDF to Word converter with OCR does the typing for you, and the good news is that it can be done without paying for an online service.

## Two kinds of PDF
A **text PDF** is created from a word processor, a spreadsheet or a website. It contains real characters, so you can select, copy and search them. Converting it is mostly a matter of putting the words into a Word file in the right order.

A **scanned PDF** is made by a scanner or a phone camera. Each page is a photograph. To get words out of it, software must recognise the shapes of the letters. That process is called OCR, short for optical character recognition. Many files are mixed: a typed contract with a scanned signature page, or a report whose appendix was added from paper.

A quick test tells you which you have. Open the PDF and try to select a sentence with your mouse or finger. If it highlights, it is text. If the whole page highlights as one block, or nothing happens, it is a scan.

## How the conversion works here
The [PDF to Word](/pdf-to-word) tool looks at each page. If a page has real text, it reads that text directly together with its position, font and style. If a page has almost no text, it draws the page as an image and reads it with OCR. The result is built into a .docx file that opens in Microsoft Word, Google Docs and LibreOffice.

The OCR engine is Tesseract, a well-known open-source project, and it is hosted on this site together with English and Hindi language data. No paid service is called, and your PDF is not uploaded. Everything happens in your browser, which is why the first scanned conversion takes a little longer while the engine loads.

## Step by step
1. Open [PDF to Word](/pdf-to-word) and choose your file.
2. Choose the language. Use English for English pages, Hindi + English for mixed pages, and Hindi only for pure Hindi.
3. Keep the suggested text recognition option (OCR is selected for scans). Under More options, turn on "Run OCR on every page" only if copied text looks like nonsense.
4. If the file is long, type a page range such as 1-20.
5. Press Convert to Word and wait. Each page is reported as it is processed. You can press Stop.
6. Download the file, open it in Word and proofread.

## What to expect from the result
The Word file is rebuilt from the position of every piece of text on the page. Page size, headings, font sizes, bold and italic, alignment, bullet lists, tables, two-column pages and pictures are carried over, so a normal letter, report or invoice looks like the PDF. Text colours, shapes, text laid over pictures and unusual fonts may differ, and a scanned table is only as good as the OCR can read it. For a brochure or a form with a complex design, treat the output as a draft to touch up. If you plan to rewrite most of the text, choose Easy editing or Continuous text under Word output.

OCR accuracy depends on the scan. Sharp pages with dark, clear text give excellent results in English. Small print, faint photocopies, stamps over text and handwriting give errors. Hindi OCR works, but it is less accurate than English, especially with conjunct letters and small matras. The tool reports the average OCR confidence so that you know how much to doubt the output.

## Proofreading checklist
Never send an OCR result without reading it. The mistakes are predictable:

- **Numbers.** The digit 0 and the letter O, 1 and l, 5 and S are the classic mix-ups. Check amounts, dates, phone numbers and reference numbers against the original.
- **Names.** Unusual names are not in the engine's vocabulary and are often misread.
- **Punctuation and quotes.** Check commas and full stops near numbers.
- **Line joins.** Lines that were split by hyphenation may need tidying.
- **Order.** In multi-column pages, check that the text reads in the right order.

## Getting better results
Start with the best scan you can make. A scan at about 200 to 300 DPI, straight, evenly lit and in focus, is far better than a dim photograph. Our guide on [OCR tips for English and Hindi scans](/blog/ocr-tips-english-hindi-scans) goes through lighting, cropping and settings. If you are scanning with a phone, read [how to scan documents clearly with your phone](/blog/how-to-scan-documents-with-phone) first. Rotate sideways pages with [Rotate PDF](/rotate-pdf) before conversion, because OCR expects upright text.

## Limits to know
To keep your browser responsive, OCR is limited to 40 pages in one run. Convert long documents in ranges, for example 1-40 and then 41-80, and join the Word files afterwards. Very large pages are reduced to a safe size. Password-protected PDFs must be unlocked before use. This tool does not recreate form fields, comments or tracked changes.

## Privacy and rights
Scanned documents often carry private details: identity numbers, addresses, salary and medical information. Because this conversion runs inside your browser, the file does not leave your device. Even so, on a shared computer you should close the tab and delete the downloaded Word file when you are done. Convert only documents that you have the right to copy and edit. Turning a book or someone else's work into an editable file does not give you permission to republish it.

## A short example
A landlord gives you a scanned rental agreement and asks you to update the rent and the dates. You open the tool, choose Hindi + English because the clauses are bilingual, and convert the first ten pages. The average confidence is 89 percent. You open the Word file and compare the money amounts and names with the scan, fix two misread words, change the rent and dates, and save. Then you export the final text to PDF from Word and have the landlord sign it. If your own tool says that a page produced no text, rescan that page in better light and convert it again.

For plain text only, without a Word file, use [OCR](/ocr), which gives you a .txt file and a preview that you can copy from.
