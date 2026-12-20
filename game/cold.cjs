const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
    p.on('console', (e) => {
      if (e.type() === 'error' || e.text().startsWith('tick ') || e.text().startsWith('shader '))
        console.log(e.text().slice(-260))
    })
    await p.goto(pathToFileURL(process.argv[2] || '../trial.html').href)
    await p.evaluate(() => {
      let before = performance.now()
      const g = document.querySelector('#loading')
      const watch = new MutationObserver(() => {
        const t = performance.now()
        console.log('tick ' + (t - before).toFixed(1) + ' ' + g.textContent)
        before = t
      })
      watch.observe(g, { subtree: true, childList: true, characterData: true })
      watch.observe(document.querySelector('#game'), { attributes: true, attributeFilter: ['hidden'] })
      const api = WebGL2RenderingContext.prototype
      const stats = {}
      window.report = stats
      for (const key of [
        'getProgramParameter',
        'getShaderParameter',
        'getUniformLocation',
        'getActiveUniform',
        'getActiveAttrib',
        'getProgramInfoLog',
        'bufferData',
        'texImage2D',
        'compileShader',
        'linkProgram',
        'drawElements',
        'drawArrays',
        'drawElementsInstanced',
        'texSubImage2D',
        'bufferSubData',
        'finish',
        'uniformMatrix4fv',
        'generateMipmap',
      ]) {
        const fn = api[key]
        stats[key] = { n: 0, total: 0, peak: 0 }
        api[key] = function (...args) {
          const t = performance.now()
          const res = fn.apply(this, args)
          const elapsed = performance.now() - t
          if (key === 'getProgramInfoLog' && elapsed >= 3) {
            const programs = this.getAttachedShaders(args[0]).map((x) => this.getShaderSource(x))
            const matches = programs.map((s) => s.match(/#define SHADER_NAME (.*)/)?.[1])
            console.log(
              'shader ' +
                Math.round(elapsed) +
                ' ' +
                matches.join('/') +
                ' ' +
                programs.map((s) => s.length).join('/') +
                ' ' +
                (performance.now() - before).toFixed(1)
            )
          }
          stats[key].n++
          stats[key].total += elapsed
          stats[key].peak = Math.max(stats[key].peak, elapsed)
          return res
        }
      }
    })
    const start = Date.now()
    await p.locator('[data-do="start"]').click()
    await p.locator('[data-do="normal"]').click()
    await p.locator('#game').waitFor({ state: 'visible', timeout: 60000 })
    console.log('total', Date.now() - start)
    const d = await p.evaluate(() =>
      Object.entries(window.report)
        .map(([k, r]) => [k, r.n, Math.round(r.total), Math.round(r.peak)])
        .filter(([k, n, t]) => t > 2)
    )
    console.log(d)
  } finally {
    await b.close()
  }
})()
