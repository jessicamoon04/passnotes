# PassNotes (working name)

**Open the app: https://jessicamoon04.github.io/passnotes/**

Missed class? Get the notes from a classmate's screen. PassNotes sends study packs between phones as a moving series of QR codes, using no mobile data.

## What works
- Write notes with a title and subject. They save on the phone as you type.
- Add flashcards and test yourself. Cards you miss come back until you know them.
- Pass a pack to another phone, and receive one with the camera. Nothing you already have is replaced unless you choose to.
- After the first visit, everything opens and works with no connection (needs a trusted HTTPS address; see below).

Not built yet: photo-to-text and AI-made summaries or flashcards.

## Run it on phones
1. Connect the computer and phones to the same Wi-Fi.
2. Run `npm install` once, then `npm run phones` (`npm.cmd` in Windows PowerShell).
3. Open the `https://` **Network** address on each phone and accept the warning about the locally made certificate.

Browsers don't allow offline storage of a site with a locally made certificate. Offline opening therefore needs the app hosted at a normal HTTPS address.

## How the transfer works
Notes are compressed and split into blocks. The first codes carry the blocks; later codes carry mixes of them (random linear coding over XOR), so a missed code does not have to come round again. A CRC-32 check confirms the notes arrived intact.

`test.html` is a page for timing transfers. Target: intact in under 15 seconds, in at least 9 of 10 tries.

## Checks
- `npm test`: transfer, study pack and flashcard logic, and real QR images
- `npm run build`, then `npm run test:camera` and `npm run test:app`: full runs in Microsoft Edge with a simulated camera and a quarter of codes dropped. The app test switches the web server off to check offline use.

## AI use
The code so far was written with Claude Code (Claude Opus 5.6).

## Libraries
zxing-wasm (QR reading), qrcode (QR drawing), fflate (compression), Vite, TypeScript, Vitest, Playwright.
