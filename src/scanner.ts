import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { Receiver, parseFrame } from './codec';
import { keepAwake } from './player';

// The QR reader is served with the app, so nothing depends on an outside server.
prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } });

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Handlers {
  ready(): void;
  progress(receiver: Receiver): void;
  /** Called before the camera stops, so timings are still available. */
  done(text: string, receiver: Receiver): void;
  failed(reason: string): void;
  cameraFailed(reason: string): void;
}

export class Scanner {
  receiver?: Receiver;
  cameraAt = 0;
  firstAt = 0;
  active = false;
  private run = 0;
  private stream?: MediaStream;
  private letSleep?: () => void;

  constructor(private video: HTMLVideoElement, private on: Handlers, private giveUpSeconds: number) {}

  stop() {
    this.run++;
    this.active = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
    this.video.srcObject = null;
    this.letSleep?.();
    this.letSleep = undefined;
  }

  async start() {
    this.stop();
    const run = this.run;
    this.receiver = undefined;
    try {
      if (!navigator.mediaDevices) throw new Error('The camera only works on an https:// address.');
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      });
      if (run !== this.run) { media.getTracks().forEach((t) => t.stop()); return; }
      this.stream = media;
      this.video.srcObject = media;
      await this.video.play();
      if (run !== this.run) return;
    } catch (e) {
      if (run !== this.run) return;
      this.stop();
      this.on.cameraFailed(message(e));
      return;
    }
    this.letSleep = keepAwake();
    this.active = true;
    this.cameraAt = performance.now();
    this.on.ready();
    void this.scan(run);
  }

  private async scan(run: number) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const { video } = this;
    while (run === this.run) {
      try {
        const side = Math.min(video.videoWidth, video.videoHeight);
        if (side) {
          canvas.width = canvas.height = Math.min(side, 800);
          // Read only the square shown on screen.
          ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
          const found = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
            formats: ['QRCode'], maxNumberOfSymbols: 1, tryHarder: true, tryRotate: false, tryInvert: false, tryDownscale: true,
          });
          if (run !== this.run) return;
          if (found[0]?.isValid && this.accept(found[0].bytes)) return;
        }
        const since = this.receiver ? this.firstAt : this.cameraAt;
        if (performance.now() - since > this.giveUpSeconds * 1000) throw new Error(`Not finished after ${this.giveUpSeconds} seconds`);
      } catch (e) {
        if (run !== this.run) return;
        this.on.failed(message(e));
        this.stop();
        return;
      }
      await new Promise(requestAnimationFrame);
    }
  }

  private accept(data: Uint8Array): boolean {
    const frame = parseFrame(data);
    if (!frame) return false;
    if (!this.receiver?.matches(frame)) { this.receiver = new Receiver(frame); this.firstAt = performance.now(); }
    const receiver = this.receiver!;
    receiver.add(frame);
    this.on.progress(receiver);
    if (!receiver.complete) return false;
    const text = receiver.finish(); // throws if the notes are damaged
    this.on.done(text, receiver);
    this.stop();
    return true;
  }
}
