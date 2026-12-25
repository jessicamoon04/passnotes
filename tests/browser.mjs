import { closeSync, mkdtempSync, openSync, rmSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const W = 640, H = 480;
export const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ignoreHTTPSErrors: true };
export const launch = (args = []) => chromium.launch({ channel: 'msedge', args: ['--use-fake-ui-for-media-stream', ...args] });
export const cameraArgs = (file) => ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${file}`];

/** Records each new code a canvas shows, then writes a camera video with every 4th code missing. */
export async function recordCodes(page, selector, ms) {
  const frames = await page.evaluate(async ([w, h, selector, ms]) => {
    const source = document.querySelector(selector), c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true }), out = [], end = performance.now() + ms;
    let last = '';
    while (performance.now() < end) {
      ctx.fillStyle = '#777'; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(source, (w - 440) / 2, (h - 440) / 2, 440, 440);
      const px = ctx.getImageData(0, 0, w, h).data;
      let s = '';
      for (let i = 0; i < px.length; i += 4) s += String.fromCharCode(16 + Math.round(px[i] * 219 / 255));
      if (s !== last) { last = s; out.push(btoa(s)); }
      await new Promise(requestAnimationFrame);
    }
    return out;
  }, [W, H, selector, ms]);
  const kept = frames.filter((_, i) => i % 4 !== 1);
  const temp = mkdtempSync(join(tmpdir(), 'passnotes-')), file = join(temp, 'codes.y4m');
  const fd = openSync(file, 'w'), chroma = Buffer.alloc(W * H / 2, 128);
  writeSync(fd, `YUV4MPEG2 W${W} H${H} F8:1 Ip A1:1 C420jpeg\n`);
  for (const f of kept) { writeSync(fd, 'FRAME\n'); writeSync(fd, Buffer.from(f, 'base64')); writeSync(fd, chroma); }
  closeSync(fd);
  return { file, recorded: frames.length, kept: kept.length, cleanUp: () => rmSync(temp, { recursive: true, force: true }) };
}

export function watch(page, url, problems) {
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) problems.push('outside request: ' + r.url()); });
}
