title: OCR Tips: How to Get Accurate Text From English and Hindi Scans
desc: Scan settings, lighting, cropping and language choices that make OCR far more accurate, plus how to check the result.
tool: ocr
---
OCR software can read a clean page almost perfectly and a poor photograph almost not at all. The software is the same in both cases. The difference is the picture you give it. Spending two minutes on the scan usually saves twenty minutes of correcting. These tips apply to the free [OCR tool](/ocr) on this site and to most OCR programs.

## What OCR actually does
OCR first finds the areas of a picture that look like text, then splits them into lines and characters, and finally guesses which letter each shape is, helped by a dictionary of likely words. It works best when letters are crisp, dark and separated from the background. It struggles when letters are blurred, touching, tiny, tilted, curved or printed over pictures.

## Start with the right image
**Resolution.** For ordinary printed text, a scan at about 200 to 300 DPI is a good target. Below about 150 DPI, small letters lose detail. Far above 400 DPI the file becomes huge without helping. If you photograph a page with a phone, fill the frame with the page so that the letters are large.

**Lighting.** Use soft daylight from a window. Avoid shadows from your hand or phone and avoid the flash, which causes bright patches. Uneven light creates dark areas that the engine mistakes for ink.

**Angle and flatness.** Hold the camera parallel to the page and keep it flat. A slanted photograph makes letters at one end smaller than at the other. For book pages near the spine, press gently to reduce curve, or accept that those lines will have errors.

**Contrast.** Dark text on a light background is ideal. Coloured backgrounds, watermarks and stamps over text reduce accuracy. A grey scan is often better than a colour scan, because it removes distracting colour.

## Prepare the file
Crop out the desk, fingers and borders before you read the picture. Straighten tilted pages, using [Rotate PDF](/rotate-pdf) for 90 degree turns. If the scan is a long PDF, extract only the pages you need with [Split PDF](/split-pdf). If you only have photographs, first combine them into a document with [Image to PDF](/image-to-pdf), or read the images directly.

## Choose the language carefully
The language setting tells the engine which letters and words to expect. Using English on a Hindi page gives meaningless characters, and using Hindi on an English page does the same. Choose **English** for English text, **Hindi** for pure Devanagari text, and **Hindi + English** for pages that mix both, such as government notices, forms and bilingual letters. Mixed mode is slower and a little less accurate on pure English, so use it only when you need it.

Hindi has features that make OCR harder: joined letters, small vowel signs above and below the line, and a headline that connects the letters of a word. Clear, large print gives good results. Old, faint or decorative fonts give more mistakes. Expect to proofread Hindi output more carefully than English.

## Read the result critically
The tool shows an average confidence figure. It is a rough guide, not a guarantee. A page can have high confidence and still contain a wrong digit in an important figure. Always compare against the original for:

- amounts, dates, percentages and reference numbers;
- phone numbers, email addresses and web addresses;
- names of people and places;
- anything that will be signed, filed or paid.

Typical mistakes are 0 for O, 1 for l or I, 5 for S, rn for m, and missing small punctuation marks.

## Things OCR cannot do well
Handwriting is mostly beyond a general engine, especially cursive. Tables are read as lines of text, so columns can run together. Very small footnotes, low-contrast stamps, text on photographs and pages with strong curves produce errors. Mathematical formulas and special symbols are unreliable. If a page matters, retype it or check each line.

## Speed and device limits
OCR runs on your own device. A clear A4 page may take a few seconds on a computer and longer on an older phone. The first use also loads the engine. To keep the browser stable, long files are limited to 40 pages per run, so process larger documents in parts, and close other heavy tabs. You can press Stop during a long job.

## Privacy
Scans often contain identity and financial details. This tool does not upload your file; the engine and language data are served from this site and run in your browser. Treat the text file like the original: store it securely and delete it from shared computers.

## From text to Word
If you want an editable document rather than plain text, use [PDF to Word](/pdf-to-word). Our guide on [converting a scanned PDF to Word](/blog/scanned-pdf-to-word-free) explains what is and is not kept. If you scan a lot of paperwork with a phone, [how to scan documents clearly with your phone](/blog/how-to-scan-documents-with-phone) has a full routine.

## A quick routine
Photograph or scan the page straight on in daylight. Crop to the page. Choose the language. Run OCR. Read through the text, fixing numbers and names first. Save the result with a clear name beside the original scan, so that you can always return to the source when something looks wrong.

## A short example
You photograph a printed notice from a notice board. The first try is tilted and in shadow, and the OCR result is full of errors. You retake it from straight above in daylight, crop away the wall, and choose Hindi + English because the notice is bilingual. The new result is clean apart from one date and a phone number, which you correct by checking the photograph. The better picture took one minute and saved much longer in fixing.
