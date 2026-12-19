title: Which Redaction Style to Use: Black, Scratch Card, Checker or Mosaic
desc: Compare the mask styles in the redact tool, learn which ones hide text completely, and avoid the blur mistakes that expose data.
tool: redact-pdf
---
Redaction means removing sensitive information from a document before you share it. People often think the job is to put something over the text. The real job is to make sure that the information cannot be recovered. The style of the mask is partly about looks and partly about safety. This guide explains the choices in the Luumiya redact tool.

## First, how redaction can fail
- **A box over live text.** If you draw a black rectangle in a PDF editor, the text can still be underneath it. Anyone can select it, copy it or search for it.
- **Weak blur.** A light blur or a pixelation with small blocks can sometimes be reversed or read by software and by careful eyes.
- **Hidden layers and metadata.** The file may contain the original text in other places, such as a form field, a comment or the document properties.
- **A semi-transparent mask.** If the colour is not fully opaque, the text shows through.

Luumiya avoids the first and last problems in the same way: each page is drawn as a flat image with the masks painted into it, and the new PDF contains only those images. There is no hidden text layer, so nothing can be selected or searched. The downside is that the whole file stops being searchable, and the file name and the original are not changed.

## The mask styles
**Solid black.** The classic. Fully opaque, easy to see, and trusted by readers. Choose it for identity numbers, account numbers, passwords and anything with legal weight.

**Scratch card.** A silver foil texture, like a lottery scratch card. It is fully opaque and looks friendly, which is useful for a document that you share with customers, in a classroom or on social media where black bars look harsh. It hides the text just as well as a black bar.

**Checker squares.** Small black and white squares. Opaque and quickly recognised as a mask. It stands out on a scan with a grey background.

**Diagonal stripes.** Dark with white diagonal lines, or with a colour you choose. It is opaque, and good for areas where you want to show that something was removed on purpose.

**Colour blocks.** Random coloured squares. Opaque and cheerful, suited to marketing material or screenshots for a presentation.

**Solid white.** Removes the text and leaves a blank space. Use it when the page should look clean, for example to remove a name from a form that you are using as a template. The reader may not realise that anything is missing, so say so if that matters.

**Custom colour.** A single opaque colour of your choice, for matching a brand or a document style.

**Mosaic.** Large blocks that take the average colour of the area. It is the only style that is not a flat cover. Use it for faces in a photograph or a signature that you want to hint at, never for text that must stay private. Even though the blocks are large, small writing under a mosaic is not a good idea.

## Choosing quickly
- Aadhaar, PAN, account or card numbers: solid black.
- Names and addresses in a shared form: solid black or scratch card.
- Details in a classroom or social media example: scratch card, checker or colour blocks.
- A line that you want removed without a trace: solid white.
- A face in a photograph: mosaic, or solid black for strong cases.

For Aadhaar specifically, our guide on [masking Aadhaar before sharing](/blog/mask-aadhaar-before-sharing) shows which digits to cover and why.

## Working faster: selecting, copying and undoing
You can click a mask to select it, drag it to move it, and drag its corner to resize it. Press Ctrl+C and Ctrl+V to copy a mask, which is useful when the same field appears on many pages, and Delete to remove it. Ctrl+Z undoes your last change and Ctrl+Y or Ctrl+Shift+Z brings it back. The arrow keys nudge a selected mask by a tiny amount, and Shift with an arrow moves it further. On a phone, the Undo, Redo, Copy, Paste and Delete buttons do the same.

## A safe routine
1. Make a copy of the original and keep it somewhere safe.
2. Draw masks slightly larger than the text, and cover every occurrence, including headers, footers and the back of the last page.
3. Choose an opaque style for private data.
4. Apply the redaction and open the new file.
5. Try to select text, and search the file for a number that you hid. You should find nothing.
6. Check the file name, because it may contain a name or number. Rename it.
7. Share only the redacted copy. If the document must also be signed, redact first and sign afterwards with [Sign PDF](/sign-pdf).

Our longer guide on [how to redact a PDF safely](/blog/how-to-redact-pdf-safely) covers more of the process, including what to do with photographs and scanned pages.

## Limits
The tool does not find sensitive data for you; you must mark every occurrence yourself. It cannot certify a redaction for legal or court use. It also cannot remove information from a document that you have already sent to someone else. When the stakes are very high, ask a professional.

## Summary
Opaque styles are the safe ones. Choose black for serious data, choose a decorative opaque style when appearance matters, and keep mosaic for pictures. Always open the result and check it.
