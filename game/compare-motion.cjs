// 用两个测试版的真实探索输入做逐帧对照。每个逻辑帧只取一次，按 30 fps 播放得到半速。
// node compare-motion.cjs 旧版/trial.html [新版/trial.html] [--scout]
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const { spawn, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const [before, after = '../trial.html'] = process.argv.slice(2).filter((v) => v !== '--scout')
if (!before) throw Error('请传入旧版测试页的本地文件位置')
const preview = process.argv.includes('--scout')
const dir = path.resolve(preview ? '../motion-scout' : '../movies')
const length = 576
const changes = [
  [0, '静立', ''],
  [18, '起步', 'W'],
  [98, '步行转跑', 'W+Shift'],
  [186, '疾跑折返', 'S+Shift'],
  [264, '松键急停', ''],
  [333, '转身起步', 'W'],
  [390, '加速', 'W+Shift'],
  [449, '跑转步行', 'W'],
  [498, '步行折返', 'S'],
  [545, '收步', ''],
]
const setup = ({ after, changes, preview }) => {
  const { drive, w, pressed, g } = probe()
  drive(true)
  w.setQuality('high')
  g.pos.set(0, 0, -0.45)
  g.camYaw = 0
  pressed.clear()
  const place = w.camera.bind(w)
  const render = w.film.render.bind(w.film)
  const ctx = document.createElement('canvas').getContext('2d', { alpha: false })
  ctx.canvas.width = 960
  ctx.canvas.height = 1080
  window.bind = { ctx, after, changes, preview }
  w.film.render = (scene, lens, _f, _a, ...rest) => {
    if (window.bind.show) render(scene, lens, 3.8, 2.62, ...rest)
  }
  // 只移动相机，始终以腰部为中心，脚下地砖与栏杆仍在世界坐标中。
  w.camera = (sim, dt, jump, body) => {
    place(sim, dt, jump, body)
    const p = body.pos,
      lens = w.cam
    lens.fov = 35.7
    lens.updateProjectionMatrix()
    lens.position.set(p.x + 3.69, p.y + 1.244, p.z - 0.684)
    lens.lookAt(p.x, p.y + 0.91, p.z)
    lens.updateMatrixWorld()
  }
}
const paint = (i) => {
  const { ctx: c, after, changes, preview } = window.bind
  const { g, pressed, simulate, w } = probe()
  const [time, caption, keys] = changes.findLast((row) => row[0] <= i)
  if (i === time) {
    pressed.clear()
    for (const k of keys.split('+').filter(Boolean)) pressed.add(k === 'Shift' ? 'ShiftLeft' : 'Key' + k)
  }
  w.between.capture(g)
  simulate(1 / 60)
  const show = (window.bind.show =
    !preview || i % 24 === 0 || i === time || [195, 201, 270, 277, 288, 507].includes(i))
  w.draw(g, 1 / 60)
  if (g.scene || g.fighting) throw Error('镜头被事件中断 ' + i)
  const out = { state: [i, keys, g.pos.x, g.pos.z, g.speed, g.yaw] }
  if (!show) return out
  c.drawImage(w.gl.domElement, 0, 0, 960, 1080)
  const line = (x, y, u, v, color) => {
    c.fillStyle = color
    c.fillRect(x, y, u, v)
  }
  const panel = c.createLinearGradient(0, 0, 0, 1080)
  for (const [x, color] of [
    [0, '#081524ea'],
    [0.168, '#0d182400'],
    [0.825, '#0d182400'],
    [1, '#091522fa'],
  ])
    panel.addColorStop(x, color)
  line(0, 0, 960, 1080, panel)
  const gold = '#e7c083',
    cream = '#fff0dc',
    muted = '#e8dfcd'
  const text = (value, x, y, font, color, align = 'left') => {
    c.font = font
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillStyle = color
    c.fillText(value, x, y)
  }
  const serif = '"STKaiti", "KaiTi", "SimSun", serif'
  const sans = '"Microsoft YaHei",sans-serif'
  line(46, 42, 4, 35, after ? gold : '#bec5ca')
  text(after ? '本次更新' : '上一版', 68, 61, 'bold 34px ' + serif, cream)
  text('0.5 ×', 909, 62, '26px Georgia', muted, 'right')
  text(caption, 47, 1015, 'bold 36px ' + serif, cream)
  let x = 647
  for (const name of ['W', 'S', 'Shift']) {
    const down = pressed.has(name === 'Shift' ? 'ShiftLeft' : 'Key' + name)
    const width = name === 'Shift' ? 109 : 65
    c.beginPath()
    c.roundRect(x, 991, width, 48, 6)
    c.fillStyle = down ? '#f4d9a6' : '#142234b0'
    c.fill()
    c.lineWidth = 1.45
    c.strokeStyle = down ? cream : '#d3cabc85'
    c.stroke()
    text(name, x + width / 2, 1016, '600 23px ' + sans, down ? '#17212b' : '#edf0ebaf', 'center')
    x += width + 12
  }
  line(after ? 0 : 959, 0, 1, 1080, '#1f2a39')
  out.image = c.canvas.toDataURL('image/jpeg', 0.972).split(',')[1]
  return out
}
async function track(browser, file, version, isNew) {
  const page = await browser.newPage({ viewport: { width: 960, height: 1080 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(-400))
  })
  const stem = path.join(dir, 'motion-' + version)
  await page.goto(pathToFileURL(file).href)
  await page.locator('[data-do=start]').click()
  await page.locator('[data-do=normal]').click()
  await page.waitForFunction(() => probe().playing)
  await page.evaluate(setup, { after: isNew, changes, preview })
  const cmd = preview
    ? null
    : spawn(
        'ffmpeg',
        [
          '-nostdin',
          '-v',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-framerate',
          '30',
          '-codec:v',
          'mjpeg',
          '-i',
          '-',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '13',
          '-threads',
          '5',
          '-vf',
          'scale=out_color_matrix=bt709',
          '-colorspace',
          'bt709',
          '-color_range',
          'tv',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-pix_fmt',
          'yuv420p',
          stem + '.mp4',
        ],
        { windowsHide: true, stdio: ['pipe', 'ignore', 'inherit'] }
      )
  const done = cmd && new Promise((resolve) => cmd.on('close', resolve))
  const report = []
  try {
    for (let i = 0; i < length; i++) {
      const { state, image } = await page.evaluate(paint, i)
      if (errors.length) throw Error(errors.join(' '))
      report.push(state)
      if (!image) continue
      const data = Buffer.from(image, 'base64')
      if (preview) fs.writeFileSync(stem + i + '.jpg', data)
      else if (!cmd.stdin.write(data)) await new Promise((resolve) => cmd.stdin.once('drain', resolve))
      if (i % 144 === 0) console.log(version, i, length)
    }
    fs.writeFileSync(stem + '.json', JSON.stringify(report))
  } finally {
    if (cmd) cmd.stdin.end()
    await page.close()
  }
  if (cmd && (await done) !== 0) throw Error('半速视频生成失败')
  return report
}
;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const a = await track(browser, before, 'before', false),
      b = await track(browser, after, 'after', true)
    const mismatches = a.filter((row, i) => row.some((v, k) => v !== b[i][k])).length
    if (mismatches) throw Error('输入或位置有差异 ' + mismatches)
    console.log('PASS', length, 'frames of matching input, position, speed and heading')
    if (!preview)
      execFileSync(
        'ffmpeg',
        [
          '-nostdin',
          '-v',
          'error',
          '-y',
          '-i',
          'motion-before.mp4',
          '-i',
          'motion-after.mp4',
          '-filter_complex',
          'hstack=inputs=2',
          '-c:v',
          'libx264',
          '-crf',
          '15',
          '-preset',
          'fast',
          '-threads',
          '6',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          'transitions.mp4',
        ],
        { cwd: dir, windowsHide: true }
      )
  } finally {
    await browser.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
