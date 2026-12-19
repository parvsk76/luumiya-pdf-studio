title: Browser-Based vs Upload PDF Tools: How to Check Where Your File Goes
desc: Understand the difference between tools that run in your browser and tools that upload your files, and learn a simple test to verify it yourself.
tool: merge-pdf
---
Most free PDF websites work in one of two ways. Some send your file to a computer owned by the website, process it there and send back the result. Others run the work on your own device. The two can look identical on the screen, but they are very different for privacy. This guide explains the difference and shows you how to check it for any site, including ours.

## How upload-based tools work
When you drop a file on an upload-based tool, your browser sends the complete file over the internet to the company's server. The server runs the software, creates the output and sends a download link. The site may say that files are deleted after an hour or a day, but you cannot see what happens to them. Copies may sit in backups, logs, caches or storage at a cloud provider, and employees or attackers could have access if something goes wrong.

The model has real advantages: it can handle very large files, run heavy software and work on a slow phone. It also has a cost: you must trust the company with every document that you process.

## How browser-based tools work
A browser-based tool sends the program to you, not the file to the program. When the page loads, it downloads JavaScript and sometimes WebAssembly, which are small programs. When you choose a file, the browser reads it from your disk into memory, the program processes it there, and the result is offered for download. The file does not leave your device. Once the page has loaded, many tools keep working even without an internet connection.

The limits are the limits of your device. A very large file on an old phone may be slow, and the heaviest tasks, such as reading text from a long scanned document, take longer than on a server. For everyday documents, it is a very good fit.

## Why it matters
Think about what people process in PDF tools: contracts, bank statements, identity cards, medical reports, salary slips, exam forms. These documents contain information that is useful for fraud. Choosing a tool that never receives the file removes a whole group of risks: data breaches at the company, staff access, accidental retention and legal requests for stored files.

## A five-minute test you can do yourself
You do not have to believe any website's claim. You can watch what your browser sends.
1. Open the tool page, for example [Merge PDF](/merge-pdf).
2. Open your browser's developer tools. In Chrome or Edge, press F12 or Ctrl+Shift+I. In Firefox, press F12.
3. Click the **Network** tab. Click the clear button so that the list is empty.
4. Choose a file in the tool and run the action.
5. Look at the list. For a browser-based tool, you will see few or no new requests, and none of them will be large uploads. For an upload tool, you will see a request with a large "Request size" or a "POST" to the company's server, and the list will show a download from their server afterwards.
If you are not comfortable with developer tools, you can also switch your device to flight mode after the page loads and run the tool. A truly browser-based tool usually continues to work, apart from steps such as sign-in.

## What can still be sent
Even a browser-based tool may contact other servers for things that are not your file. These include fonts, the program files themselves, advertising, analytics and sign-in. On Luumiya, the tools themselves make no request that carries your file. If you sign in, a request is made to our account service, which carries your email and settings only. If ads are active, Google's ad scripts load on the page. You can see all of this in the Network tab.

## Questions to ask about any online tool
- Does it say clearly where processing happens?
- Does the privacy policy match what the page says?
- Does it need an account for everything, or only for extras?
- Does it ask for permissions that a PDF tool does not need, such as your contacts or location?
- Is the site on HTTPS, and does it have a named owner and a way to contact them?
- Does it add a watermark or a hidden limit after you have done the work?

## Other good habits
- Do not process documents on a computer that you do not control.
- Redact private details before using any online tool when you can; see [redaction styles](/blog/redaction-styles-black-scratch-mosaic).
- Download results only from the site that you used, and scan files with your normal security software.
- Delete files from the downloads folder when you finish, especially on shared devices.

## Where browser-based tools are not enough
Some jobs need a server: very large batches, heavy video or machine learning models, or tasks that need a trusted party to hold a key, such as a certificate-based digital signature. In those cases, choose a reputable provider, read their policy, and share the minimum.

## Summary
If a tool runs in your browser, your file stays with you. Verify it with the Network tab, and keep the habit for every site. Our [merge tool](/merge-pdf), [compressor](/compress-pdf) and every other Luumiya tool are built this way, and our [privacy policy](/privacy-policy) describes exactly what is and is not collected.
