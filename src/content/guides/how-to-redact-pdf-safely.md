title: How to Redact a PDF Safely (and Why Black Boxes Alone Fail)
desc: Avoid the classic redaction mistake, remove private details properly and verify the result before sharing.
tool: redact-pdf
---
Redaction means removing information so that the recipient cannot get it back. It is not the same as covering it up. The difference has embarrassed companies, law firms and public bodies around the world, and it is easy to avoid.

## The black box mistake
In many editors you can draw a black rectangle over a name. On screen the name is gone. In the file, however, the text is often still there, underneath the shape. Anyone can select the area and copy it, search for the word, or delete the rectangle. Highlighting text in black has the same weakness.

A safe method must delete the underlying content, not decorate it. The [Redact PDF](/redact-pdf) tool takes a simple and strict approach: it draws every page as an image, paints your boxes into that image, and builds a new PDF from the images only. The original text layer is not carried over.

## Decide what to remove
Read the whole document before drawing anything. Look for:

- identity numbers, account numbers and card numbers;
- phone numbers, email addresses and home addresses;
- dates of birth, signatures and photographs;
- names of people who are not party to the matter;
- QR codes and barcodes, which may encode the very details you are hiding;
- headers, footers, stamps and handwritten margin notes.

The same detail often appears more than once, for instance in a header on every page. Nothing is found automatically here, so go page by page.

## Redact step by step
1. Keep the original file somewhere safe.
2. Open [Redact PDF](/redact-pdf) and choose a copy.
3. Drag a box over each item. Make boxes slightly larger than the text.
4. Move through all pages. Use Undo box if you make a mistake.
5. Press Apply redaction and download the new file.

## Verify before you send
Open the downloaded file in a different viewer. Try to select text: you should not be able to. Search for a name or number you removed: there should be no match. Zoom in around each box and check that no letters peep out above or below. Page through to the end.

## Do not forget the file name and the context
A file called ramesh-kumar-salary.pdf reveals what the boxes hid. Rename it. Think also about what can be inferred: hiding a name but leaving a unique job title and date may identify the person anyway. Share only the pages needed, using [Split PDF](/split-pdf).

## Trade-offs
Because pages become images, the document is no longer searchable or accessible to screen readers, and the file may be larger. Use [Compress PDF](/compress-pdf) if a limit applies, and check the redacted areas again afterwards.

For legal proceedings, regulatory disclosure or large batches, follow your organisation's approved process and get professional advice. A free browser tool is convenient for everyday sharing but is not a certified redaction system.

## Why local processing matters here
The file you redact is by definition sensitive. Uploading the unredacted version to an unknown server in order to hide information would undo the purpose. This tool reads and rewrites the file inside your browser. You can check the Network tab to see that the document is not sent anywhere.

## A short checklist
Original saved; every page reviewed; every repeat covered; codes covered; output opened and searched; file renamed; only necessary pages shared. Two minutes spent on this list is cheaper than asking someone to delete a message they have already read.

## A short example
You need to show a landlord proof of salary. The slip includes your tax number, bank account, employee code and home address. The landlord needs your name, employer, month and pay. Box out the rest, including the account number repeated in the footer, apply, then search the new file for the last digits of the account. No result and no selectable text means the job is done. Rename the file and send only that page.

Ask yourself one last question before sending: if this file were forwarded to a stranger, is there anything on it I would regret? If yes, go back and cover it.

## Redaction of scanned documents
A scan has no text layer to begin with, but the same care applies. The box must be painted into the picture itself, not saved as a movable annotation. Watch for details that appear twice, such as a number printed and also handwritten, and for faint show-through from the back of a thin sheet. If the scan was made with OCR, it carries a hidden text layer; rebuilding the pages as images removes that layer as well.

## When redaction is not the answer
Sometimes it is better not to send the document at all. If the recipient only needs to confirm one fact, ask whether a letter or an official certificate from the issuer would serve. A document that never leaves your device cannot be misread, forwarded or reversed, and an issuer's letter is usually easier to trust than an edited copy full of black boxes.
