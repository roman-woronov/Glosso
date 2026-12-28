import { createHash } from 'node:crypto'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

/** foliate-js can load PDFs through a 13 MB copy of PDF.js. Glosso reads EPUBs, so leave it out. */
const withoutPdf = {
  name: 'glosso:without-pdf',
  enforce: 'pre',
  resolveId: (id, from) => (id === './pdf.js' && from?.includes('foliate-js') ? '\0no-pdf' : null),
  load: (id) => (id === '\0no-pdf' ? `export const makePDF = () => { throw new Error('PDF is not supported') }` : null),
}

/** Writes a service worker that keeps the whole app, dictionary included, for offline use. */
const offline = {
  name: 'glosso:offline',
  apply: 'build',
  async generateBundle(_, bundle) {
    const { readdir, readFile } = await import('node:fs/promises')
    const publicFiles = (await readdir('public', { recursive: true, withFileTypes: true }))
      .filter((f) => f.isFile())
      .map((f) => `${f.parentPath}/${f.name}`.replace(/^public\//, ''))
    const files = [...Object.keys(bundle), ...publicFiles].filter((f) => f !== 'index.html').sort()
    const hash = createHash('sha256').update(files.join())
    for (const f of publicFiles) hash.update(await readFile(`public/${f}`))
    this.emitFile({
      type: 'asset',
      fileName: 'sw.js',
      source: `const CACHE = 'glosso-${hash.digest('hex').slice(0, 12)}'
const FILES = ${JSON.stringify(['./', ...files])}
addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => skipWaiting())))
addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('glosso-') && k !== CACHE).map((k) => caches.delete(k))))
  .then(() => clients.claim())))
addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return
  e.respondWith(request.mode === 'navigate'
    ? fetch(request).catch(() => caches.match('./', { ignoreVary: true }))
    : caches.match(request, { ignoreVary: true }).then((hit) => hit ?? fetch(request)))
})
`,
    })
  },
}

export default defineConfig({
  plugins: [withoutPdf, vue({ template: { compilerOptions: { isCustomElement: (t) => t.startsWith('foliate-') } } }), offline],
  clearScreen: false,
  server: { port: 5173, strictPort: true, host: process.env.TAURI_DEV_HOST || false },
  optimizeDeps: { exclude: ['foliate-js'] },
  build: { target: ['chrome105', 'safari16.4', 'firefox121'] },
  test: { include: ['tests/*.test.js'] },
})
