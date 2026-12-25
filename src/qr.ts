import QRCode from 'qrcode';

/** QR modules for a frame. A fixed mask pattern avoids a slow search on every code; packed data is already random-looking. */
export function qrModules(bytes: Uint8Array): { size: number; dark: Uint8Array } {
  const qr = QRCode.create([{ data: new Uint8ClampedArray(bytes) as unknown as Uint8Array, mode: 'byte' }] as never, {
    errorCorrectionLevel: 'L',
    maskPattern: 2,
  });
  return { size: qr.modules.size, dark: qr.modules.data as Uint8Array };
}

export const QUIET_ZONE = 4;

export function drawQr(canvas: HTMLCanvasElement, bytes: Uint8Array) {
  const { size, dark } = qrModules(bytes);
  const total = size + QUIET_ZONE * 2;
  // Whole device pixels per module keep the edges sharp.
  const scale = Math.max(1, Math.floor((canvas.clientWidth * devicePixelRatio) / total));
  if (canvas.width !== total * scale) canvas.width = canvas.height = total * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (dark[y * size + x]) ctx.fillRect((x + QUIET_ZONE) * scale, (y + QUIET_ZONE) * scale, scale, scale);
    }
  }
}
