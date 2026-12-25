import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { HEADER_SIZE, Receiver, Sender, crc32, parseFrame } from '../src/codec';
import { QUIET_ZONE, qrModules } from '../src/qr';
import { SAMPLE_NOTES, heavyPack } from '../src/sample';
import { summarise, type Result } from '../src/results';

function rng(seed: number) { return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32; }

function transfer(text: string, block: number, loss: number, start = 0, seed = 1) {
  const sender = new Sender(text, block, 8), random = rng(seed);
  let receiver: Receiver | undefined;
  for (let i = start; i < start + sender.blocks * 20 + 200; i++) {
    if (random() < loss) continue;
    const frame = parseFrame(sender.frame(i))!;
    receiver ??= new Receiver(frame);
    receiver.add(frame);
    if (receiver.complete) return { text: receiver.finish(), receiver, sender };
  }
  throw new Error('never completed');
}

describe('codec', () => {
  it('computes standard CRC-32', () => expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926));
  it('needs no extra codes when none are missed', () => {
    const t = transfer(SAMPLE_NOTES, 400, 0);
    expect(t.text).toBe(SAMPLE_NOTES);
    expect(t.receiver.received).toBe(t.sender.blocks);
  });
  it.each([0.1, 0.3, 0.6])('recovers at %f loss with few extra codes', (loss) => {
    let extra = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const t = transfer(SAMPLE_NOTES, 150, loss, 0, seed);
      expect(t.text).toBe(SAMPLE_NOTES);
      extra += t.receiver.received - t.sender.blocks;
    }
    expect(extra / 50).toBeLessThan(4);
  });
  it('recovers the heavy pack', () => {
    const t = transfer(heavyPack(), 400, 0.3);
    expect(t.text).toBe(heavyPack());
    expect(t.sender.packed.length).toBeGreaterThan(9500);
  });
  it('works when the camera starts late', () => expect(transfer(SAMPLE_NOTES, 250, 0.2, 977).text).toBe(SAMPLE_NOTES));
  it('handles tiny notes, accents and emoji', () => {
    for (const s of ['a', 'Ẹ káàárọ̀ 📚 naïve', 'x'.repeat(5000)]) expect(transfer(s, 150, 0.3).text).toBe(s);
  });
  it('ignores foreign and truncated codes', () => {
    expect(parseFrame(new TextEncoder().encode('https://example.com/some/long/address'))).toBeNull();
    expect(parseFrame(new Sender('hello', 150, 8).frame(0).slice(0, 60))).toBeNull();
  });
  it('refuses damaged notes', () => {
    const s = new Sender(SAMPLE_NOTES, 400, 8);
    let r: Receiver | undefined;
    for (let i = 0; i < s.blocks; i++) {
      const bytes = s.frame(i);
      if (i === 1) bytes[HEADER_SIZE + 5] ^= 1;
      const f = parseFrame(bytes)!;
      (r ??= new Receiver(f)).add(f);
    }
    expect(() => r!.finish()).toThrow(/damaged/);
  });
});

describe('real QR images', () => {
  beforeAll(() => {
    const wasm = readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm');
    prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.length) as ArrayBuffer } });
  });
  it.each([150, 250, 400, 600, 900])('reads back every byte at %i bytes per code', async (block) => {
    const s = new Sender(SAMPLE_NOTES, block, 8);
    for (const index of [0, s.blocks - 1, s.blocks + 7]) {
      const bytes = s.frame(index), { size, dark } = qrModules(bytes), scale = 4;
      const side = (size + QUIET_ZONE * 2) * scale, data = new Uint8ClampedArray(side * side * 4).fill(255);
      for (let y = 0; y < size * scale; y++) for (let x = 0; x < size * scale; x++) {
        if (dark[Math.floor(y / scale) * size + Math.floor(x / scale)]) data.fill(0, ((y + 16) * side + x + 16) * 4, ((y + 16) * side + x + 16) * 4 + 3);
      }
      const found = await readBarcodes({ data, width: side, height: side, colorSpace: 'srgb' } as ImageData, { formats: ['QRCode'] });
      expect(found[0].bytes).toEqual(bytes);
    }
  });
});

it('passes a pair only at 9 of 10 under 15 seconds', () => {
  const base: Result = { at: '', sender: 'A', receiver: 'B', conditions: 'Normal', ok: true, note: '', seconds: 5, secondsFromCamera: 6, bytesPerCode: 400, fps: 8, rawBytes: 1000, packedBytes: 500, codesNeeded: 2, codesRead: 2, codesMissed: 0 };
  const set = (slow: number) => Array.from({ length: 10 }, (_, i) => ({ ...base, seconds: i < slow ? 15 : 5 }));
  expect(summarise(set(1))[0].verdict).toBe('Pass');
  expect(summarise(set(2))[0].verdict).toBe('Not yet');
  expect(summarise(set(0).slice(1))[0].verdict).toBe('1 more to go');
});
