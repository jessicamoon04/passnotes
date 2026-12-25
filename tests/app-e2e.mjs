// The app: write, save, study, then pass notes to another phone with the web server switched off.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { preview } from 'vite';
import { cameraArgs, launch, phone, recordCodes, watch } from './browser.mjs';

process.env.PASSNOTES_HTTP = '1';
const url = 'http://localhost:4556/', problems = [], shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const shot = (page, name) => shots && page.screenshot({ path: join(shots, name + '.png') });
const server = await preview({ preview: { port: 4556, host: 'localhost', strictPort: true } });
let up = true, a, b, video;
const stopServer = async () => { if (up) { up = false; const done = new Promise((r) => server.httpServer.close(r)); server.httpServer.closeAllConnections?.(); await done; } };
const h1 = (page, text) => page.waitForFunction((t) => document.querySelector('h1')?.textContent.includes(t), text, { timeout: 10000 });
const button = (page, name) => page.getByRole('button', { name }).click();
const link = (page, name) => page.getByRole('link', { name }).click();
const NOTES = 'Glycolysis happens in the cytoplasm.\n<img src=x onerror=alert(1)>\n' + Array.from({ length: 60 }, (_, i) => `Fact ${i}: ${(i * 7919 % 9973).toString(36)} ATP`).join('\n');
try {
  a = await launch();
  const ctx = await a.newContext(phone), one = await ctx.newPage();
  one.on('dialog', (d) => d.accept());
  watch(one, url, problems);
  await one.goto(url);
  await one.getByText('Ready to use without internet').waitFor();
  await shot(one, 'library-empty');
  await link(one, 'Write notes');
  await one.getByLabel('Title').fill('Cell respiration');
  await one.getByLabel('Subject').fill('Biology');
  await one.getByLabel('Notes', { exact: true }).fill(NOTES);
  for (const [q, ans] of [['Where does glycolysis happen?', 'In the cytoplasm'], ['Net ATP from glycolysis?', '2']]) {
    await button(one, 'Add a flashcard');
    await one.getByLabel('Question').last().fill(q);
    await one.getByLabel('Answer').last().fill(ans);
  }
  await shot(one, 'edit');
  await button(one, 'Done'); // leaves before the autosave delay, so this also checks nothing is lost
  await h1(one, 'Cell respiration');

  await stopServer();
  await one.reload();
  await h1(one, 'Cell respiration');
  assert.equal(await one.locator('.sheet').textContent(), NOTES, 'notes saved');
  assert.equal(await one.locator('main img').count(), 0, 'notes never become HTML');
  await shot(one, 'pack');

  await link(one, 'Test yourself');
  await button(one, 'Show answer'); await shot(one, 'study');
  await button(one, 'Not yet');
  for (let i = 0; i < 2; i++) { await button(one, 'Show answer'); await button(one, 'I knew it'); }
  await one.getByText('1 of 2 right first time').waitFor();
  await link(one, 'Back to notes');
  await link(one, 'Pass to a classmate');
  await shot(one, 'send');
  video = await recordCodes(one, '.code', 4000);
  await link(one, 'Back to notes');

  // Second phone: opened once with the server up, then used without it.
  const again = await preview({ preview: { port: 4556, host: 'localhost', strictPort: true } });
  b = await launch(cameraArgs(video.file));
  const two = await (await b.newContext(phone)).newPage();
  watch(two, url, problems);
  await two.goto(url);
  await two.getByText('Ready to use without internet').waitFor();
  const closed = new Promise((r) => again.httpServer.close(r)); again.httpServer.closeAllConnections?.(); await closed;
  await two.reload();
  const receive = async () => { await link(two, 'Receive notes'); await button(two, 'Start camera'); await two.getByText('Arrived intact').waitFor({ timeout: 40000 }); };
  await receive();
  await shot(two, 'received');
  await button(two, 'Save to my notes');
  await h1(two, 'Cell respiration');
  assert.equal(await two.locator('.sheet').textContent(), NOTES, 'notes identical on second phone');
  await two.getByText('Test yourself (2 cards)').waitFor();

  // Receiving again: recognised as the same, then never overwrites an edited copy.
  await link(two, 'My notes'); await receive();
  await two.getByText('You already have these notes').waitFor();
  await link(two, 'Open them'); await link(two, 'Edit');
  await two.getByLabel('Title').fill('My own version'); await button(two, 'Done');
  await h1(two, 'My own version');
  await link(two, 'My notes'); await receive();
  await button(two, 'Keep both');
  await h1(two, '(received)');
  await link(two, 'My notes');
  await two.getByText('My own version').waitFor();
  assert.equal(await two.locator('.packs li').count(), 2);
  await shot(two, 'library');

  await link(one, 'My notes'); await link(one, /Cell respiration/); await button(one, 'Delete');
  await one.getByText('Nothing here yet').waitFor();
  assert.deepEqual(problems, []);
  console.log('app e2e passed', { recorded: video.recorded, kept: video.kept });
} catch (e) {
  for (const p of [...(a?.contexts() ?? []), ...(b?.contexts() ?? [])].flatMap((c) => c.pages())) console.log('PAGE', p.url(), (await p.locator('body').innerText().catch(String)).slice(0, 400));
  console.log({ problems });
  throw e;
} finally {
  await a?.close(); await b?.close(); video?.cleanUp();
  await stopServer();
}
