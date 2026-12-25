import { Sender } from './codec';
import { playCodes } from './player';
import { Scanner, message } from './scanner';
import { SAMPLE_NOTES, heavyPack } from './sample';
import { clearResults, loadResults, saveResult, summarise, toCsv, TARGET_SECONDS } from './results';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const PHONES = ['iPhone 12', 'Redmi 12C', 'Redmi 14C', 'Tecno Camon 30', 'Other'];

// ---- Tabs
function show(tab: string) {
  stopSending(); stopReceiving();
  for (const s of document.querySelectorAll<HTMLElement>('main > section')) s.hidden = s.id !== tab;
  for (const b of document.querySelectorAll<HTMLElement>('nav button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  if (tab === 'results') renderResults();
}
for (const b of document.querySelectorAll<HTMLElement>('nav button')) b.onclick = () => show(b.dataset.tab!);

// ---- Send
const notes = $<HTMLTextAreaElement>('notes'), bytes = $<HTMLSelectElement>('bytes'), fps = $<HTMLSelectElement>('fps'), pack = $<HTMLSelectElement>('pack');
notes.value = SAMPLE_NOTES;
let stopCodes: (() => void) | undefined;
const makeSender = () => new Sender(notes.value, +bytes.value, +fps.value);

function estimate() {
  try {
    const s = makeSender();
    $('estimate').textContent = `${s.rawSize} bytes of notes, packed to ${s.packed.length}. ${s.blocks} codes, so about ${(s.blocks / s.fps).toFixed(1)} seconds if none are missed.`;
    $<HTMLButtonElement>('send-start').disabled = false;
  } catch (e) {
    $('estimate').textContent = message(e);
    $<HTMLButtonElement>('send-start').disabled = true;
  }
}
pack.onchange = () => { notes.value = pack.value === 'heavy' ? heavyPack() : SAMPLE_NOTES; estimate(); };
notes.oninput = bytes.onchange = fps.onchange = estimate;

$('send-start').onclick = () => {
  const sender = makeSender();
  $('send-setup').hidden = true; $('send-live').hidden = false;
  stopCodes = playCodes($<HTMLCanvasElement>('code'), sender, (shown, perSecond) => {
    $('send-status').textContent = `Code ${shown} (${sender.blocks} needed). Showing ${perSecond ? perSecond.toFixed(1) : '–'} per second. Turn brightness up.`;
  });
};
function stopSending() { stopCodes?.(); stopCodes = undefined; $('send-setup').hidden = false; $('send-live').hidden = true; }
$('send-stop').onclick = stopSending;

// ---- Receive
const senderPhone = $<HTMLSelectElement>('sender'), receiverPhone = $<HTMLSelectElement>('receiver');
for (const [select, key] of [[senderPhone, 'passnotes-sender'], [receiverPhone, 'passnotes-receiver']] as const) {
  select.append(new Option('Choose…', ''), ...PHONES.map((p) => new Option(p)));
  select.value = localStorage.getItem(key) ?? '';
  select.onchange = () => localStorage.setItem(key, select.value);
}
const status = $('receive-status');

const scanner = new Scanner($<HTMLVideoElement>('video'), {
  ready() {
    $('viewer').hidden = false; $('receive-fail').hidden = false;
    status.textContent = 'Point the camera at the codes and fill the square.';
  },
  progress(r) {
    $<HTMLProgressElement>('progress').value = r.solved / r.blocks;
    status.textContent = `${r.solved} of ${r.blocks} parts. ${r.missed} codes missed so far.`;
  },
  done(text, r) {
    const seconds = log(true, 'Intact');
    stopReceiving();
    status.textContent = `Arrived intact in ${seconds.toFixed(1)} seconds. ${seconds < TARGET_SECONDS ? 'Within' : 'Over'} the ${TARGET_SECONDS} second target. ${r.missed} codes missed.`;
    $('received-text').textContent = text;
    $('received').hidden = false;
    $('receive-start').textContent = 'Start next try';
  },
  failed: fail,
  cameraFailed(reason) { stopReceiving(); status.textContent = `The camera did not start: ${reason}`; },
}, 60);

function stopReceiving() {
  scanner.stop();
  $('viewer').hidden = true; $('receive-fail').hidden = true; $('receive-start').hidden = false;
}

function log(ok: boolean, note: string) {
  const { receiver, cameraAt, firstAt } = scanner;
  const now = performance.now();
  const seconds = receiver ? (now - firstAt) / 1000 : 0;
  saveResult({
    at: new Date().toISOString(), sender: senderPhone.value, receiver: receiverPhone.value,
    conditions: $<HTMLSelectElement>('conditions').value, ok, note,
    seconds: +seconds.toFixed(2), secondsFromCamera: +((now - cameraAt) / 1000).toFixed(2),
    bytesPerCode: receiver?.first.blockSize ?? 0, fps: receiver?.first.fps ?? 0,
    rawBytes: receiver?.first.rawSize ?? 0, packedBytes: receiver?.first.packedSize ?? 0,
    codesNeeded: receiver?.blocks ?? 0, codesRead: receiver?.received ?? 0, codesMissed: receiver?.missed ?? 0,
  });
  return seconds;
}

function fail(note: string) {
  log(false, note);
  stopReceiving();
  status.textContent = `Failed try logged: ${note}`;
  $('receive-start').textContent = 'Start next try';
}
$('receive-fail').onclick = () => fail('Gave up');

$('receive-start').onclick = () => {
  if (!senderPhone.value || !receiverPhone.value) { status.textContent = 'Choose both phones first, so the result is logged correctly.'; return; }
  $('received').hidden = true; $<HTMLProgressElement>('progress').value = 0;
  $('receive-start').hidden = true;
  status.textContent = 'Starting the camera…';
  void scanner.start();
};

// ---- Results
function renderResults() {
  const box = $('summary');
  box.replaceChildren();
  $('csv').hidden = true; $('results-status').textContent = '';
  const groups = summarise(loadResults());
  if (!groups.length) box.textContent = 'No tries yet. Finish a transfer on the Receive screen first.';
  for (const g of groups) {
    const card = document.createElement('div'); card.className = 'card';
    const title = document.createElement('b'); title.textContent = g.label;
    const line = document.createElement('span');
    line.textContent = `${g.passes} of ${g.tries} within target. Typical time ${g.median === null ? '–' : `${g.median.toFixed(1)} s`}. `;
    const verdict = document.createElement('strong'); verdict.textContent = g.verdict;
    card.append(title, line, verdict); box.append(card);
  }
}
$('copy').onclick = async () => {
  const csv = toCsv(loadResults());
  if (!csv) { $('results-status').textContent = 'There is nothing to copy yet.'; return; }
  try { await navigator.clipboard.writeText(csv); $('results-status').textContent = 'Copied.'; }
  catch { const t = $<HTMLTextAreaElement>('csv'); t.value = csv; t.hidden = false; t.select(); $('results-status').textContent = 'Select and copy the text below.'; }
};
$('clear').onclick = () => { if (confirm('Delete all results saved on this phone?')) { clearResults(); renderResults(); } };

document.addEventListener('visibilitychange', () => {
  if (document.hidden && scanner.active) { stopReceiving(); status.textContent = 'Stopped because you left the page. This try was not logged.'; }
});

estimate();
show('send');
