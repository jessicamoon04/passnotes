import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

/** Writes a service worker that stores every built file, so the whole app opens with no connection. */
function offline(): Plugin {
  return {
    name: 'passnotes-offline', apply: 'build',
    writeBundle({ dir }) {
      const files = readdirSync(dir!, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js' && !f.name.startsWith('.'))
        .map((f) => join(f.parentPath, f.name).slice(dir!.length + 1).replace(/\\/g, '/')).sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(dir!, f)));
      const urls = files.map((f) => (f === 'index.html' ? './' : `./${f}`));
      const source = readFileSync('src/sw.js', 'utf8');
      writeFileSync(join(dir!, 'sw.js'), source.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', () => JSON.stringify(urls)));
    },
  };
}

// Phones only allow camera access on HTTPS, so local servers use a self-signed certificate.
// Browsers refuse service workers on such certificates, so the offline test uses plain http://localhost.
export default defineConfig({
  base: './',
  plugins: [offline(), ...(process.env.PASSNOTES_HTTP ? [] : [basicSsl()])],
  build: { target: 'es2020', rollupOptions: { input: ['index.html', 'test.html'] } },
});
