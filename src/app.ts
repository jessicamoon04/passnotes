import { Sender } from './codec';
import { decodePack, encodePack, isBlank, newPack, readyCards, sameContent, StudySession, titleOf, type Card, type Pack } from './pack';
import { playCodes } from './player';
import { Scanner, message } from './scanner';
import { allPacks, deletePack, getPack, putPack } from './store';

type Child = Node | string | false | undefined;
/** Builds elements with text nodes only, so notes from another phone can never run as HTML. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c): c is Node | string => !!c));
  return el;
}
const link = (href: string, text: string, className = '') => h('a', { href, className }, text);
const button = (text: string, onclick: () => void, className = '') => h('button', { type: 'button', onclick, className }, text);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const main = document.querySelector('main')!;
let leave: (() => void | Promise<void>) | undefined;
let visit = 0;
let offline: 'checking' | 'ready' | 'unavailable' = 'checking';

async function route() {
  const mine = ++visit;
  const cleanup = leave;
  leave = undefined;
  try {
    await cleanup?.();
    const [, view = '', id = ''] = location.hash.split('/');
    const pack = id ? await getPack(decodeURIComponent(id)) : undefined;
    const packs = view ? [] : await allPacks();
    if (mine !== visit) return;
    if (!view) showLibrary(packs);
    else if (view === 'new') showEdit(newPack());
    else if (view === 'receive') showReceive();
    else if (!pack) screen('Notes not found', h('p', null, 'These notes are not on this phone. They may have been deleted.'));
    else if (view === 'edit') showEdit(pack);
    else if (view === 'send') showSend(pack);
    else if (view === 'study') showStudy(pack);
    else showPack(pack);
  } catch (e) {
    if (mine === visit) screen('Something went wrong', h('p', null, `Your notes could not be opened: ${message(e)}`), button('Try again', () => void route(), 'primary'));
  }
}

function screen(title: string, ...children: Child[]) {
  const heading = h('h1', { tabIndex: -1 }, title);
  main.replaceChildren(...[heading, ...children].filter((c): c is Node | string => !!c));
  document.title = title === 'My notes' ? 'PassNotes' : `${title} · PassNotes`;
  scrollTo(0, 0);
  heading.focus({ preventScroll: true });
}
const back = (href = '#/', text = 'My notes') => link(href, `‹ ${text}`, 'back');

function showLibrary(packs: Pack[]) {
  screen('My notes',
    h('div', { className: 'actions two' }, link('#/new', 'Write notes', 'button primary'), link('#/receive', 'Receive notes', 'button')),
    packs.length
      ? h('ul', { className: 'packs' }, ...packs.map((p) => h('li', null, h('a', { href: `#/pack/${p.id}` },
          h('span', { className: 'subject' }, p.subject.trim() || 'No subject'),
          h('strong', null, titleOf(p)),
          h('span', { className: 'meta' }, readyCards(p).length ? plural(readyCards(p).length, 'flashcard') : 'No flashcards yet')))))
      : h('p', { className: 'empty' }, 'Nothing here yet. Write up a class, or receive notes from a classmate’s screen. No data needed.'),
    offlineNote());
}
function offlineNote() {
  const note = h('p', { className: 'offline', id: 'offline' }, offlineText());
  note.setAttribute('role', 'status');
  return note;
}
function offlineText() {
  return offline === 'ready' ? '✓ Ready to use without internet.'
    : offline === 'unavailable' ? 'Not ready for offline use. Connect to the internet and open this page again.'
    : 'Getting ready for offline use. Stay connected…';
}

function showPack(pack: Pack) {
  const cards = readyCards(pack);
  screen(titleOf(pack), back(),
    pack.subject.trim() && h('p', { className: 'subject' }, pack.subject),
    h('div', { className: 'actions' },
      link(`#/send/${pack.id}`, 'Pass to a classmate', 'button primary'),
      cards.length ? link(`#/study/${pack.id}`, `Test yourself (${plural(cards.length, 'card')})`, 'button') : link(`#/edit/${pack.id}`, 'Add flashcards', 'button')),
    h('div', { className: 'sheet' }, pack.notes.trim() ? pack.notes : 'No written notes in this pack.'),
    h('div', { className: 'actions two' }, link(`#/edit/${pack.id}`, 'Edit', 'button'),
      button('Delete', () => {
        if (!confirm(`Delete “${titleOf(pack)}” from this phone? This can’t be undone.`)) return;
        deletePack(pack.id).then(() => { location.hash = '#/'; }, (e) => alert(`Could not delete: ${message(e)}`));
      }, 'danger')));
}

function showEdit(pack: Pack) {
  const status = h('p', { className: 'hint' }, 'Changes save as you type.');
  status.setAttribute('role', 'status');
  let timer = 0, dirty = false, saving = Promise.resolve();
  const save = () => {
    clearTimeout(timer);
    if (!dirty) return saving;
    dirty = false;
    pack.updatedAt = Date.now();
    const copy = structuredClone(pack);
    saving = saving.then(async () => {
      try { await putPack(copy); status.textContent = 'Saved on this phone.'; }
      catch (e) { dirty = true; status.textContent = `Not saved: ${message(e)}`; }
    });
    return saving;
  };
  const changed = () => {
    if (isBlank(pack) && location.hash === '#/new') return;
    dirty = true;
    status.textContent = 'Saving…';
    if (location.hash === '#/new') history.replaceState(null, '', `#/edit/${pack.id}`);
    clearTimeout(timer);
    timer = window.setTimeout(save, 400);
  };
  const onHide = () => { if (document.hidden) void save(); };
  document.addEventListener('visibilitychange', onHide);
  leave = () => { document.removeEventListener('visibilitychange', onHide); return save(); };

  const field = (label: string, input: HTMLInputElement | HTMLTextAreaElement, set: (v: string) => void) => {
    input.oninput = () => { set(input.value); changed(); };
    return h('label', null, label, input);
  };
  const list = h('div', { className: 'cards' });
  const addCard = (card: Card, focus = false) => {
    const q = h('textarea', { rows: 2, value: card.q, maxLength: 5000 });
    const row = h('fieldset', null, h('legend', null, 'Flashcard'),
      field('Question', q, (v) => { card.q = v; }),
      field('Answer', h('textarea', { rows: 2, value: card.a, maxLength: 5000 }), (v) => { card.a = v; }),
      button('Remove card', () => {
        if ((card.q.trim() || card.a.trim()) && !confirm('Remove this flashcard?')) return;
        pack.cards.splice(pack.cards.indexOf(card), 1);
        row.remove(); changed(); add.focus();
      }, 'quiet'));
    list.append(row);
    if (focus) q.focus();
  };
  const add = button('Add a flashcard', () => { const card = { q: '', a: '' }; pack.cards.push(card); addCard(card, true); });
  pack.cards.forEach((c) => addCard(c));
  screen(isBlank(pack) ? 'Write notes' : 'Edit notes', back(),
    field('Title', h('input', { value: pack.title, maxLength: 120, placeholder: 'Cell respiration' }), (v) => { pack.title = v; }),
    field('Subject', h('input', { value: pack.subject, maxLength: 60, placeholder: 'Biology' }), (v) => { pack.subject = v; }),
    field('Notes', h('textarea', { rows: 12, value: pack.notes, maxLength: 150_000 }), (v) => { pack.notes = v; }),
    h('h2', null, 'Flashcards'), list, add, status,
    button('Done', () => { location.hash = isBlank(pack) ? '#/' : `#/pack/${pack.id}`; }, 'primary'));
}

function showSend(pack: Pack) {
  const canvas = h('canvas', { className: 'code' });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Moving code for your classmate to scan');
  const status = h('p', { className: 'hint' });
  let slow = false, stop: (() => void) | undefined;
  const play = () => {
    stop?.();
    try {
      const sender = new Sender(encodePack(pack), slow ? 250 : 400, slow ? 6 : 8);
      status.textContent = `About ${plural(Math.max(1, Math.ceil(sender.blocks / sender.fps)), 'second')} if they hold steady. Keep this open until their phone says the notes arrived.`;
      stop = playCodes(canvas, sender, () => {});
    } catch (e) { canvas.hidden = true; status.textContent = message(e); }
  };
  const toggle = button('Not scanning? Use simpler codes', () => {
    slow = !slow; toggle.textContent = slow ? 'Use normal codes' : 'Not scanning? Use simpler codes'; play();
  });
  screen(`Passing “${titleOf(pack)}”`, back(`#/pack/${pack.id}`, 'Back to notes'),
    h('p', null, 'On your classmate’s phone, open PassNotes and tap Receive notes. Turn your brightness up.'), canvas, status, toggle);
  leave = () => stop?.();
  play();
}

function showReceive() {
  const video = h('video', { playsInline: true, muted: true });
  video.setAttribute('playsinline', '');
  const viewer = h('div', { className: 'viewer', hidden: true }, video);
  const bar = h('progress', { max: 1, value: 0, hidden: true });
  bar.setAttribute('aria-label', 'Transfer progress');
  const status = h('p', null, 'Ask your classmate to open their notes and tap Pass to a classmate. Then point this phone at their screen.');
  status.setAttribute('role', 'status');
  const result = h('div', null);
  const reset = (text: string) => { viewer.hidden = true; bar.hidden = true; start.hidden = false; start.textContent = 'Try again'; status.textContent = text; };
  const mine = visit;
  const scanner = new Scanner(video, {
    ready() { viewer.hidden = false; status.textContent = 'Fill the square with the moving code and hold steady.'; },
    progress(r) { bar.hidden = false; bar.value = r.solved / r.blocks; status.textContent = `${Math.round((r.solved / r.blocks) * 100)}% received`; },
    done(text) {
      try {
        const pack = decodePack(text);
        viewer.hidden = true; bar.hidden = true;
        status.textContent = 'Arrived intact.';
        getPack(pack.id).then((existing) => { if (mine === visit) offer(pack, existing); }).catch((e) => reset(`Your saved notes could not be checked: ${message(e)}`));
      } catch (e) { reset(message(e)); }
    },
    failed(reason) { reset(`${reason}. Move closer, or ask your classmate to use simpler codes.`); },
    cameraFailed(reason) { reset(`The camera did not start: ${reason}. Check that camera access is allowed for this page.`); },
  }, 90);
  const start = button('Start camera', () => {
    start.hidden = true; result.replaceChildren(); bar.value = 0; status.textContent = 'Starting the camera…'; void scanner.start();
  }, 'primary');

  /** Nothing is saved or replaced until the person chooses. */
  function offer(pack: Pack, existing?: Pack) {
    const keep = (p: Pack) => putPack({ ...p, updatedAt: Date.now() }).then(
      () => { location.hash = `#/pack/${p.id}`; }, (e) => { status.textContent = `Not saved: ${message(e)}`; });
    const about = h('p', { className: 'arrived' }, h('strong', null, titleOf(pack)), ` ${pack.subject ? `${pack.subject} · ` : ''}${plural(pack.cards.length, 'flashcard')}`);
    if (existing && sameContent(existing, pack)) result.replaceChildren(about, h('p', null, 'You already have these notes.'), link(`#/pack/${pack.id}`, 'Open them', 'button primary'));
    else if (existing) result.replaceChildren(about, h('p', null, 'You have a different version of these notes.'),
      button('Keep both', () => void keep({ ...pack, id: crypto.randomUUID(), title: `${titleOf(pack)} (received)` }), 'primary'),
      button('Replace mine', () => void keep(pack)));
    else result.replaceChildren(about, button('Save to my notes', () => void keep(pack), 'primary'));
    result.querySelector<HTMLElement>('button, a')?.focus();
  }
  const onHide = () => { if (document.hidden && scanner.active) { scanner.stop(); reset('Stopped because you left the page.'); } };
  document.addEventListener('visibilitychange', onHide);
  leave = () => { document.removeEventListener('visibilitychange', onHide); scanner.stop(); };
  screen('Receive notes', back(), viewer, bar, status, start, result);
}

function showStudy(pack: Pack, cards = readyCards(pack)) {
  if (!cards.length) { screen('No flashcards yet', back(`#/pack/${pack.id}`, 'Back to notes'), link(`#/edit/${pack.id}`, 'Add flashcards', 'button primary')); return; }
  const session = new StudySession(cards);
  const home = () => back(`#/pack/${pack.id}`, 'Back to notes');
  const next = () => {
    const card = session.current;
    if (!card) {
      const again = session.toReview;
      screen('All done', home(), h('p', { className: 'score' }, `${session.firstTry} of ${session.total} right first time`),
        again.length > 0 && button(`Practise the ${plural(again.length, 'card')} you missed`, () => showStudy(pack, again), 'primary'),
        button('Go through them all again', () => showStudy(pack)));
      return;
    }
    const answer = h('p', { className: 'answer', hidden: true, tabIndex: -1 }, card.a);
    const reveal = button('Show answer', () => { answer.hidden = false; reveal.hidden = true; choices.hidden = false; answer.focus(); }, 'primary');
    const choose = (knew: boolean) => { session.answer(knew); next(); };
    const choices = h('div', { className: 'actions two', hidden: true }, button('Not yet', () => choose(false)), button('I knew it', () => choose(true), 'primary'));
    screen('Test yourself', home(), h('p', { className: 'hint' }, `${plural(session.left, 'card')} left`),
      h('div', { className: 'flash' }, h('p', { className: 'question' }, card.q), answer), reveal, choices);
  };
  next();
}

async function setUpOffline() {
  const set = (s: typeof offline) => { offline = s; const el = document.getElementById('offline'); if (el) el.textContent = offlineText(); };
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return set('unavailable');
  try {
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    set('ready');
  } catch { set('unavailable'); }
  // Asks the browser not to clear saved notes when space runs low.
  void navigator.storage?.persist?.().catch(() => {});
}

addEventListener('hashchange', () => void route());
void route();
void setUpOffline();
