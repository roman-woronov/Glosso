// Browser check of the built app:  npm run build && node tests/e2e.mjs [screenshot folder]
// Needs Playwright with Chromium.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const [shots, hostile] = process.argv.slice(2)
const PORT = 4199
const url = `http://localhost:${PORT}/`
const server = spawn('npx', ['vite', 'preview', '--port', PORT, '--strictPort'], { stdio: 'ignore', detached: true })
// The hostile book asks for an image from here; the content security policy must stop it.
let trackerHits = 0
const tracker = createServer((_, res) => { trackerHits++; res.end() }).listen(4198)
let failed = 0
const check = (name, ok, info = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info === '' ? '' : `  [${info}]`}`)
}
for (let i = 0; i < 50 && !(await fetch(url).catch(() => 0)); i++) await new Promise((r) => setTimeout(r, 100))

const pageFrame = async (page) => {
  for (let i = 0; i < 50; i++) {
    const f = page.frames().find((x) => x.url().startsWith('blob:'))
    if (f && (await f.locator('p').count().catch(() => 0))) return f
    await page.waitForTimeout(100)
  }
  throw new Error('no book page')
}
// Screen position of a word that is on the current page.
const locate = async (page, word) => {
  const f = await pageFrame(page)
  return f.evaluate((w) => {
    const frame = frameElement.getBoundingClientRect()
    const walker = document.createTreeWalker(document.body, 4)
    while (walker.nextNode()) {
      for (const m of walker.currentNode.data.matchAll(/[\p{L}\u00AD]+/gu)) {
        if (m[0] !== w) continue
        const r = document.createRange()
        r.setStart(walker.currentNode, m.index)
        r.setEnd(walker.currentNode, m.index + m[0].length)
        const b = r.getClientRects()[0]
        const x = frame.left + b.left + b.width / 2
        const y = frame.top + b.top + b.height / 2
        if (x > 0 && x < top.innerWidth && y > 0 && y < top.innerHeight) return { x, y }
      }
    }
  }, word)
}
const position = (page) => page.locator('footer input').inputValue().then(Number)

async function run(name, context, body) {
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await body(page).catch((e) => check(`${name}: finished`, false, e.message.split('\n')[0]))
  check(`${name}: no page errors`, !errors.length, errors.join('; '))
  await context.close()
}
const openSample = async (page) => {
  await page.getByRole('button', { name: /Die Verwandlung/ }).click()
  await page.locator('.page.ready').waitFor()
  await page.waitForTimeout(400)
}

const browser = await chromium.launch()
setTimeout(() => { console.log('FAIL timed out'); process.kill(-server.pid); process.exit(1) }, 50_000).unref()
const common = (name, touch) => async (page) => {
  const shot = (s) => shots && page.screenshot({ path: `${shots}/${name}-${s}.png` })
  const tap = async (p) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y))
  await shot('home')
  await openSample(page)
  const f = await pageFrame(page)
  check(`${name}: paragraphs are kept`, (await f.locator('p').count()) > 20, await f.locator('p').count())
  await shot('page')

  const word = await locate(page, 'Träumen')
  await tap(word)
  const sheet = page.locator('.sheet')
  await sheet.locator('h2').waitFor()
  const t = await sheet.innerText()
  check(`${name}: Träumen -> der Traum, dream`, /der\s*Traum/.test(t) && /dream/.test(t), t.replace(/\s+/g, ' '))
  const box = await sheet.boundingBox()
  check(`${name}: sheet leaves the word visible`, word.y < box.y || word.y > box.y + box.height)
  await page.waitForTimeout(100)
  await shot('word')

  // Tapping quickly must never show one word's meaning under another.
  await tap(await locate(page, 'Kopf'))
  await tap(await locate(page, 'Rücken'))
  await page.waitForTimeout(200)
  check(`${name}: last tap wins`, /Rücken/.test(await sheet.locator('h2').first().innerText()))

  await page.keyboard.press('Escape')
  check(`${name}: Escape closes the sheet`, (await sheet.count()) === 0)
  const before = await position(page)
  const { width, height } = page.viewportSize()
  await tap({ x: width - 6, y: height / 2 })
  await page.waitForTimeout(600)
  check(`${name}: edge tap turns the page`, (await position(page)) > before)

  await tap({ x: 6, y: height / 2 })
  await page.waitForTimeout(600)
  check(`${name}: and back again`, (await position(page)) === before)
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    const send = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: height / 2 }] })
    await send('touchStart', width - 60)
    for (let x = width - 90; x > 60; x -= 30) await send('touchMove', x)
    await send('touchEnd')
    await page.waitForTimeout(700)
    check(`${name}: swipe turns the page`, (await position(page)) > before && (await sheet.count()) === 0)
  }

  await page.getByRole('button', { name: 'Contents' }).click()
  await page.getByRole('button', { name: 'Kapitel II', exact: true }).click()
  await page.waitForTimeout(500)
  check(`${name}: contents jump`, (await page.locator('.chapter').innerText()) === 'Kapitel II')

  const size = async () => (await pageFrame(page)).evaluate(() => parseFloat(getComputedStyle(document.querySelector('p')).fontSize))
  const small = await size()
  await page.getByRole('button', { name: 'Text settings' }).click()
  await page.getByRole('button', { name: 'Larger text' }).click()
  await page.getByRole('button', { name: 'Dark' }).click()
  await page.waitForTimeout(300)
  check(`${name}: text size works`, (await size()) > small)
  await shot('dark')
  await page.goBack()
  check(`${name}: back closes the book`, await page.getByRole('heading', { name: /Read German/ }).isVisible())
  await openSample(page)
  await page.getByRole('button', { name: 'Close book' }).click()
  await page.getByRole('heading', { name: /Read German/ }).waitFor()
  await page.reload()
  check(`${name}: theme is remembered`, (await page.locator('html').getAttribute('data-theme')) === 'dark')
}

const { defaultBrowserType, ...pixel } = devices['Pixel 7']
await Promise.all([
  browser.newContext({ viewport: { width: 1280, height: 800 } }).then((c) => run('desktop', c, common('desktop', false))),
  browser.newContext(pixel).then((c) => run('phone', c, common('phone', true))),
  browser.newContext().then((c) => run('offline', c, async (page) => {
    await page.evaluate(() => navigator.serviceWorker.ready)
    await c.setOffline(true)
    await page.reload()
    await openSample(page)
    const p = await locate(page, 'erwachte')
    await page.mouse.click(p.x, p.y)
    await page.locator('.sheet h2').waitFor()
    const t = await page.locator('.sheet').innerText()
    check('offline: app, book and dictionary work', /erwachen/.test(t), t.replace(/\s+/g, ' '))
  })),
  browser.newContext().then((c) => run('bad file', c, async (page) => {
    await page.locator('input[type=file]').setInputFiles({ name: 'x.epub', mimeType: 'application/epub+zip', buffer: Buffer.from('nonsense') })
    check('bad file: explained', /could not be opened/.test(await page.getByRole('alert').innerText()))
  })),
  hostile && browser.newContext().then((c) => run('hostile book', c, async (page) => {
    await page.locator('input[type=file]').setInputFiles(hostile)
    await page.locator('.page.ready').waitFor()
    await page.waitForTimeout(800)
    await (await pageFrame(page)).locator('h1').click()
    check('hostile book: scripts do not run', (await page.evaluate(() => window.PWNED)) === undefined)
    check('hostile book: nothing leaves the device', trackerHits === 0)
    const p = await locate(page, 'Wört\u00ADer\u00ADbuch')
    await page.mouse.click(p.x, p.y)
    await page.locator('.sheet h2').waitFor()
    check('soft hyphens are handled', /das\s*Wörterbuch/.test(await page.locator('.sheet').innerText()))
  })),
])
await browser.close()
tracker.close()
try { process.kill(-server.pid) } catch { /* already gone */ }
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
