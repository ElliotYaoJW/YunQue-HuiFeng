// 在独立测试页把角膜临时标为品红色，直接测量眼睑实际遮住的像素。
// 不修改发布构建的材质。通过深度测试同时检查左右眼、侧面和仰视角度。
const fs = require('node:fs')
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const esbuild = require('esbuild')
const { pack } = require('./pack-model.cjs')

async function review() {
  process.chdir(__dirname)
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  const errors = []
  try {
    const p = await b.newPage({ viewport: { width: 864, height: 619 } })
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 290))
    })
    await p.goto(pathToFileURL('../trial.html').href)
    await p.locator('[data-do=gallery]').click()
    await p.waitForFunction(() => window.probe?.().gallery?.ready && probe().page === 'gallery')
    await p.evaluate(() => probe().drive(true))
    const binary = fs.readFileSync('hero.glb')
    const data = pack(binary)
    // 在浏览器和 Node 各自读取一份原始数据，逐字节比较，覆盖模型的实际打包路径。
    const load = esbuild.buildSync({
      entryPoints: ['resources.ts'],
      globalName: 'AvatarIO',
      bundle: true,
      format: 'iife',
      write: false,
      target: 'es2021',
    }).outputFiles[0].text
    await p.addScriptTag({ content: load })
    const match = await p.evaluate(
      async ([base, compressed]) => {
        const raw = atob(base)
        const result = new Uint8Array(
          await AvatarIO.modelData(Uint8Array.from(atob(compressed), (x) => x.charCodeAt(0)))
        )
        if (raw.length !== result.length) return false
        for (let i = 0; i < raw.length; i++) if (raw.charCodeAt(i) !== result[i]) return false
        return true
      },
      [binary.toString('base64'), data.toString('base64')]
    )
    assert(match)
    const tests = await p.evaluate(() => {
      const { gallery: a, w } = probe()
      a.switch('sword')
      a.closeup()
      a.draw(1 / 60)
      const h = a.hero,
        c = a.cam,
        r = w.gl
      const parts = {}
      h.root.traverse((x) => {
        if (x.isSkinnedMesh) parts[x.material.name] = x
      })
      const attr = Object.values(parts)
        .filter((x) => ['Hair', 'Fibers'].includes(x.material.name))
        .map((m) => {
          const f = m.geometry.getAttribute('strandFlow')
          let min = 2,
            max = 0
          for (let i = 0; i < f.count; i++) {
            const len = Math.hypot(f.getX(i), f.getY(i), f.getZ(i))
            min = Math.min(min, len)
            max = Math.max(max, len)
          }
          return { name: m.material.name, count: f.count, min, max }
        })
      const m = parts.Cornea.material
      const shader = { vertexShader: '', fragmentShader: '', uniforms: {} }
      m.onBeforeCompile(shader, r)
      const { gazeAim, closure } = shader.uniforms
      const aim = (x, y, z) => h.root.position.clone().set(x, y, z)
      let time = 0
      function look(v, dt = 1 / 60) {
        time += dt
        h.update({ action: 'idle', calm: !v, lookAt: v, dt, t: 0, speed: 0, time, snapSheath: true })
        return gazeAim.value.toArray()
      }
      const directions = []
      for (const pt of [
        aim(1, 1.61, -3),
        aim(-1, 1.61, -3),
        aim(0.05, 2.8, -5),
        aim(0, 0.79, -4),
        undefined,
      ]) {
        for (let k = 0; k < 21; k++) look(pt)
        const initial = look(pt)
        const stopped = look(pt, 0)
        directions.push({
          x: initial[0],
          y: initial[1],
          drift: Math.hypot(initial[0] - stopped[0], initial[1] - stopped[1]),
        })
      }
      // 保留骨骼、蒙皮和曲面。只有最后的片元颜色换成纯色，读回原始 WebGL 像素。
      m.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace(
          '#include <opaque_fragment>',
          'gl_FragColor=vec4(1.,0.,1.,1.); return;'
        )
      }
      m.customProgramCacheKey = () => 'occlusion-test'
      m.needsUpdate = true
      r.setRenderTarget(null)
      r.setSize(864, 619, false)
      const gl = r.getContext(),
        width = gl.drawingBufferWidth,
        height = gl.drawingBufferHeight
      const rgba = new Uint8Array(width * height * 4)
      const shots = []
      c.aspect = width / height
      c.fov = 19
      c.updateProjectionMatrix()
      const head = parts.Face.skeleton.getBoneByName('Head')
      const render = (t, yaw, pitch) => {
        h.update({ action: 'idle', time: t, calm: true, speed: 0, t: 0, dt: 1 / 60, snapSheath: true })
        h.root.updateMatrixWorld(true)
        const center = head.localToWorld(aim(0, 0.107, -0.066))
        c.position
          .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
          .multiplyScalar(0.389)
          .add(center)
        c.lookAt(center)
        r.render(a.scene, c)
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
        let left = 0,
          right = 0
        for (let k = 0; k < rgba.length; k += 4)
          if (rgba[k] > 245 && rgba[k + 1] < 6 && rgba[k + 2] > 245) {
            if ((k / 4) % width < width / 2) left++
            else right++
          }
        return { t, closed: closure.value, left, right, total: left + right }
      }
      for (const [yaw, pitch] of [
        [0, 0.013],
        [0.68, 0.03],
        [-0.69, 0.016],
        [0.21, -0.37],
        [-0.24, 0.34],
        [1.1, -0.11],
      ]) {
        const row = [2.6, 2.685, 2.709, 2.738, 2.811, 2.94].map((t) => render(t, yaw, pitch))
        shots.push({ yaw, pitch, row })
      }
      return { shots, directions, attr, size: [width, height] }
    })
    fs.mkdirSync('../turns', { recursive: true })
    fs.writeFileSync(
      '../turns/eyes.json',
      JSON.stringify({ modelBytes: binary.length, packedBytes: data.length, match, ...tests }, null, 2)
    )
    console.log('Chrome', b.version(), 'GLB', binary.length, data.length, 'decoded bytes identical', match)
    console.log(
      'gaze',
      tests.directions.map((r) => [+r.x.toFixed(2), +r.y.toFixed(2), r.drift])
    )
    for (const s of tests.shots)
      console.log(
        s.yaw,
        s.pitch,
        s.row.map((r) => r.total)
      )
    assert(!errors.length, errors.join(' '))
    assert(tests.attr.length === 2)
    for (const f of tests.attr) assert(f.min > 0.9999 && f.max < 1.0001)
    const d = tests.directions
    assert(d[0].x < -7 && d[1].x > 7 && d[2].y < d[3].y - 8)
    assert(d.every((r) => r.drift === 0))
    for (const { row } of tests.shots) {
      const open = row[0].total
      assert(open > 700)
      assert(row[3].closed > 0.999 && row[3].total === 0, '闭眼时露出角膜')
      assert(row[1].total < open * 0.86 && row[1].total > open * 0.14)
      assert(row[2].total < row[1].total)
      assert(row[4].total > row[3].total && row[5].total > row[4].total)
    }
    console.log('PASS eye geometry, gaze and hair flow')
  } finally {
    await b.close()
  }
}
review().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
