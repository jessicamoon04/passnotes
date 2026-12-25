// The transfer test page: heavy pack, a quarter of codes dropped.
import { preview } from 'vite';
import { cameraArgs, launch, phone, recordCodes, watch } from './browser.mjs';

const url = 'https://127.0.0.1:4555/', problems = [];
const server = await preview({ preview: { port: 4555, host: '127.0.0.1', strictPort: true } });
let a, b, video;
try {
  a = await launch();
  const send = await (await a.newContext(phone)).newPage();
  watch(send, url, problems);
  await send.goto(url + 'test.html');
  await send.selectOption('#pack', 'heavy');
  await send.click('#send-start');
  video = await recordCodes(send, '#code', 6000);
  b = await launch(cameraArgs(video.file));
  const receive = await (await b.newContext(phone)).newPage();
  watch(receive, url, problems);
  await receive.goto(url + 'test.html');
  await receive.click('[data-tab=receive]');
  await receive.selectOption('#sender', 'Tecno Camon 30');
  await receive.selectOption('#receiver', 'iPhone 12');
  await receive.click('#receive-start');
  await receive.waitForFunction(() => /Arrived|Failed|did not/.test(document.getElementById('receive-status').textContent), null, { timeout: 40000 });
  const status = await receive.textContent('#receive-status');
  const identical = await receive.textContent('#received-text') === await send.inputValue('#notes');
  const log = await receive.evaluate(() => JSON.parse(localStorage.getItem('passnotes-test-results')));
  console.log({ recorded: video.recorded, kept: video.kept, status, identical, problems });
  if (!identical || log.length !== 1 || !log[0].ok || problems.length) process.exitCode = 1;
} finally {
  await a?.close(); await b?.close(); video?.cleanUp();
  await new Promise((r) => server.httpServer.close(r));
}
