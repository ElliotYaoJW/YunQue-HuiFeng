// 仅监听回环地址，校验网页包中的所有资源都在自身目录内，并实际在限速浏览器触发游戏。
const { chromium } = require('playwright')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { gzipSync } = require('node:zlib')
const root = path.resolve(process.argv[2] || '../site')
const gzip = process.argv.includes('--gzip')
const files = new Map(
  fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => [d.name, fs.readFileSync(path.join(root, d.name))])
)
const type = {
  '.ogg': 'audio/ogg',
  '.bin': 'application/octet-stream',
  '.html': 'text/html; charset=utf-8',
  '.webp': 'image/webp',
  '.js': 'text/javascript; charset=utf-8',
}
const server = http.createServer((req, res) => {
  const name = req.url === '/' ? 'index.html' : req.url.slice(1)
  if (name === 'favicon.ico') {
    res.writeHead(204)
    res.end()
    return
  }
  const data = files.get(name)
  if (!data || !type[path.extname(name)]) {
    res.writeHead(404)
    res.end()
    return
  }
  const encoded = gzip && /\.(js|html)$/.test(name)
  const bytes = encoded ? gzipSync(data, { level: 6 }) : data
  res.writeHead(200, {
    'Content-Type': type[path.extname(name)],
    'Content-Length': bytes.length,
    ...(encoded ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}),
    'Cache-Control': name === 'index.html' ? 'no-store' : 'public, max-age=300',
  })
  res.end(bytes)
})
const snapshots = path.join(__dirname, '../web-qa')
fs.mkdirSync(snapshots, { recursive: true })
async function check() {
  const b = await chromium.launch({ channel: process.env.APP_BROWSER || 'chrome', headless: true })
  try {
    const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
    const origin = 'http://127.0.0.1:' + server.address().port
    const errors = [],
      requests = [],
      seen = new Set()
    p.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text().slice(0, 300))
    })
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (e) => {
      if (e.url().startsWith(origin + '/')) {
        requests.push(e.url().slice(origin.length + 1))
        seen.add(requests.at(-1))
      } else if (/^https?:/.test(e.url())) errors.push(e.url().slice(0, 120))
    })
    p.on('response', (e) => {
      if (e.status() >= 400) errors.push('HTTP ' + e.status() + ' ' + e.url().slice(-80))
    })
    const c = await p.context().newCDPSession(p)
    await c.send('Network.enable')
    await c.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 42,
      downloadThroughput: 2500000,
      uploadThroughput: 500000,
    })
    const click = (n) =>
      p
        .locator('[data-do="' + n + '"]:visible')
        .last()
        .click()
    const show = (selector) => p.locator(selector).first().waitFor({ state: 'visible', timeout: 50000 })
    const snap = (n) => p.screenshot({ path: path.join(snapshots, n + '.jpg'), quality: 95 })
    const start = Date.now()
    await p.goto(origin + '/index.html', { waitUntil: 'domcontentloaded' })
    await show('#entry')
    assert(await p.evaluate(() => !('probe' in window)))
    const menu = Date.now() - start
    await p.evaluate(() => {
      const label = document.querySelector('#loading')
      window.stageTiming = []
      const watch = new MutationObserver(() => {
        window.stageTiming.push({ label: label.textContent, when: Math.round(performance.now()) })
      })
      watch.observe(label, { childList: true })
      // 浏览器的高精度时间与外部测试程序等待定位器返回的时间分开记。
      const game = document.querySelector('#game')
      const reveal = new MutationObserver(() => {
        if (game.hidden) return
        reveal.disconnect()
        window.stageTiming.push({ label: '恢复输入', when: Math.round(performance.now()) })
        requestAnimationFrame(() => {
          window.stageTiming.push({ label: '进入下一帧', when: Math.round(performance.now()) })
        })
      })
      reveal.observe(game, { attributes: true, attributeFilter: ['hidden'] })
    })
    await click('start')
    await click('normal')
    const begin = Date.now()
    await show('#game')
    const ready = Date.now()
    await p.waitForFunction(() => window.stageTiming.some((s) => s.label === '进入下一帧'))
    const stages = await p.evaluate(() => window.stageTiming)
    console.log('Loading stages', stages)
    const times = await p.evaluate(() =>
      performance.getEntriesByType('resource').map((x) => ({
        name: x.name.split('/').at(-1),
        transfer: x.transferSize,
        when: Math.round(x.responseEnd),
      }))
    )
    console.log('Cold', b.version(), {
      menu,
      begin: begin - start,
      ready: ready - start,
      fromClick: ready - begin,
      network: times.reduce((s, t) => s + t.transfer, 0),
    })
    const total = [...files.values()].reduce((a, b) => a + b.length, 0)
    console.log('files', files.size, total, requests.length, 'requests')
    assert(total <= 8000000)
    assert.equal(requests.filter((f) => f.endsWith('.bin')).length, 1, '模型请求重复')
    for (const f of files.keys()) assert(seen.has(f), '资源未使用 ' + f)
    await p.waitForTimeout(350)
    await snap('bridge')
    await p.keyboard.down('w')
    await show('#guide')
    await p.keyboard.up('w')
    await p.keyboard.press('e')
    await show('#cutscene')
    await p.waitForTimeout(540)
    await p.reload()
    await click('continue')
    await show('#game')
    assert.equal(await p.locator('#task').innerText(), '穿过断云桥')
    await p.keyboard.press('p')
    await click('exit')
    await click('home')
    await click('duel')
    await click('normal')
    await show('#game')
    assert.equal(await p.locator('#chief').innerText(), '负钟兽')
    await p.keyboard.down('w')
    await p.waitForTimeout(1610)
    await p.keyboard.up('w')
    await p.keyboard.press('r')
    await p.waitForTimeout(640)
    await snap('boss')
    await p.waitForTimeout(2200)
    await p.keyboard.press('p')
    await click('exit')
    await click('home')
    await click('gallery')
    await show('#who')
    await click('close')
    await p.waitForTimeout(350)
    await snap('hero')
    assert(!errors.length, errors.join('\n'))
    fs.writeFileSync(
      path.join(snapshots, gzip ? 'network-gzip.json' : 'network.json'),
      JSON.stringify(
        {
          chrome: b.version(),
          gzip,
          simulatedDownloadMbps: 20,
          latencyMs: 42,
          total,
          menu,
          begin: begin - start,
          ready: ready - start,
          fromClick: ready - begin,
          stages,
          times,
        },
        null,
        2
      )
    )
    console.log('WEB PASS')
  } finally {
    await b.close()
  }
}
server.listen(0, '127.0.0.1', () => {
  check()
    .catch((e) => {
      console.error(e)
      process.exitCode = 1
    })
    .finally(() => server.close())
})
