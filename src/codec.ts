// Turns notes into an endless series of small frames, and rebuilds them from any large enough subset.
// Frames 0..k-1 carry the data itself. Later frames are XOR mixes of random blocks, so whichever
// codes the camera missed can be recovered without waiting for those exact codes to come round again.
import { deflateSync, inflateSync } from 'fflate';

const VERSION = 1;
export const HEADER_SIZE = 22;
export const MAX_NOTES_BYTES = 200_000;
const MAX_BLOCKS = 2000;

export interface Frame {
  id: number; // CRC-32 of the compressed pack: identifies the pack and proves it arrived intact
  packedSize: number;
  rawSize: number;
  blockSize: number;
  fps: number;
  index: number;
  data: Uint8Array;
}

export function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

/** Which source blocks are mixed into a frame, as a bitmask. Must match on both phones. */
function mask(id: number, index: number, k: number): Uint32Array {
  const bits = new Uint32Array(Math.ceil(k / 32));
  if (index < k) {
    bits[index >>> 5] = (1 << (index & 31)) >>> 0;
    return bits;
  }
  let state = (id ^ Math.imul(index, 0x9e3779b1)) >>> 0;
  for (let w = 0; w < bits.length; w++) {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    bits[w] = (t ^ (t >>> 14)) >>> 0;
  }
  if (k & 31) bits[bits.length - 1] &= 2 ** (k & 31) - 1;
  if (bits.every((w) => w === 0)) bits[0] = 1;
  return bits;
}

const has = (bits: Uint32Array, i: number) => ((bits[i >>> 5] >>> (i & 31)) & 1) === 1;

function xorInto(target: Uint8Array | Uint32Array, source: Uint8Array | Uint32Array) {
  for (let i = 0; i < target.length; i++) target[i] ^= source[i];
}

export class Sender {
  readonly blocks: number;
  readonly id: number;
  readonly rawSize: number;
  readonly packed: Uint8Array;

  constructor(text: string, readonly blockSize: number, readonly fps: number) {
    const raw = new TextEncoder().encode(text);
    if (!raw.length) throw new Error('There are no notes to send.');
    if (raw.length > MAX_NOTES_BYTES) throw new Error('These notes are too long to send by QR.');
    this.rawSize = raw.length;
    this.packed = deflateSync(raw, { level: 9 });
    this.id = crc32(this.packed);
    this.blocks = Math.ceil(this.packed.length / blockSize);
    if (this.blocks > MAX_BLOCKS) throw new Error('Too many codes. Use more data per code.');
  }

  frame(index: number): Uint8Array {
    const out = new Uint8Array(HEADER_SIZE + this.blockSize);
    const view = new DataView(out.buffer);
    out.set([0x50, 0x4e, VERSION, this.fps]); // "PN"
    view.setUint32(4, this.id);
    view.setUint32(8, this.packed.length);
    view.setUint32(12, this.rawSize);
    view.setUint16(16, this.blockSize);
    view.setUint32(18, index);
    const body = out.subarray(HEADER_SIZE);
    const bits = mask(this.id, index, this.blocks);
    for (let i = 0; i < this.blocks; i++) {
      if (has(bits, i)) xorPartial(body, this.packed.subarray(i * this.blockSize, (i + 1) * this.blockSize));
    }
    return out;
  }
}

/** XOR a possibly shorter source; the missing tail counts as zeros. */
function xorPartial(target: Uint8Array, source: Uint8Array) {
  for (let i = 0; i < source.length; i++) target[i] ^= source[i];
}

/** Returns null for anything that is not a valid PassNotes code, since a camera can see any QR code. */
export function parseFrame(bytes: Uint8Array): Frame | null {
  if (bytes.length <= HEADER_SIZE || bytes[0] !== 0x50 || bytes[1] !== 0x4e || bytes[2] !== VERSION) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frame: Frame = {
    fps: bytes[3],
    id: view.getUint32(4),
    packedSize: view.getUint32(8),
    rawSize: view.getUint32(12),
    blockSize: view.getUint16(16),
    index: view.getUint32(18),
    data: bytes.slice(HEADER_SIZE),
  };
  if (frame.data.length !== frame.blockSize || !frame.packedSize || !frame.rawSize) return null;
  if (frame.rawSize > MAX_NOTES_BYTES || Math.ceil(frame.packedSize / frame.blockSize) > MAX_BLOCKS) return null;
  return frame;
}

export class Receiver {
  readonly blocks: number;
  private rows = new Map<number, { bits: Uint32Array; data: Uint8Array }>();
  private seen = new Set<number>();
  private lowest = Infinity;
  private highest = -1;

  constructor(readonly first: Frame) {
    this.blocks = Math.ceil(first.packedSize / first.blockSize);
  }

  get solved() { return this.rows.size; }
  get received() { return this.seen.size; }
  /** Codes shown between the first and last one we read that the camera did not catch. */
  get missed() { return this.highest < 0 ? 0 : this.highest - this.lowest + 1 - this.seen.size; }
  get complete() { return this.solved === this.blocks; }

  matches(f: Frame) {
    const a = this.first;
    return f.id === a.id && f.packedSize === a.packedSize && f.rawSize === a.rawSize && f.blockSize === a.blockSize;
  }

  /** Gaussian elimination over XOR: each useful frame removes one unknown block. */
  add(frame: Frame) {
    if (!this.matches(frame) || this.seen.has(frame.index)) return;
    this.seen.add(frame.index);
    this.lowest = Math.min(this.lowest, frame.index);
    this.highest = Math.max(this.highest, frame.index);
    if (this.complete) return;
    const bits = mask(frame.id, frame.index, this.blocks);
    const data = frame.data.slice();
    for (let i = 0; i < this.blocks; i++) {
      if (!has(bits, i)) continue;
      const row = this.rows.get(i);
      if (!row) {
        this.rows.set(i, { bits, data });
        return;
      }
      xorInto(bits, row.bits);
      xorInto(data, row.data);
    }
  }

  /** Rebuild the notes. Throws if they did not arrive intact. */
  finish(): string {
    if (!this.complete) throw new Error('Not enough codes yet.');
    const { blockSize, packedSize, rawSize, id } = this.first;
    const packed = new Uint8Array(this.blocks * blockSize);
    for (let i = this.blocks - 1; i >= 0; i--) {
      const row = this.rows.get(i)!;
      const data = row.data.slice();
      for (let j = i + 1; j < this.blocks; j++) {
        if (has(row.bits, j)) xorInto(data, packed.subarray(j * blockSize, (j + 1) * blockSize));
      }
      packed.set(data, i * blockSize);
    }
    const exact = packed.slice(0, packedSize);
    if (crc32(exact) !== id) throw new Error('The notes arrived damaged.');
    // Capping the output stops a hostile code from expanding into a huge file.
    const raw = inflateSync(exact, { out: new Uint8Array(rawSize) });
    if (raw.length !== rawSize) throw new Error('The notes arrived damaged.');
    return new TextDecoder().decode(raw);
  }
}
