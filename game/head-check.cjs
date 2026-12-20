// 通过游戏内的观物阁折返复测 30 / 60 / 120 Hz。只在需要留图的帧开启后期渲染。
const { chromium } = require('playwright')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const dir = '../turns'
async function review() {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  fs.mkdirSync(dir, { recursive: true })
  try {
    const p = await b.newPage({ viewport: { width: 802, height: 856 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.goto(pathToFileURL('../trial.html').href)
    await p.locator('[data-do=gallery]').click()
    await p.waitForFunction(() => probe()?.gallery?.ready && probe().page === 'gallery')
    await p.evaluate(() => {
      const { drive, w } = probe()
      drive(true)
      w.setQuality('high')
    })
    const report = []
    for (const hz of [60, 30, 120]) {
      const { metrics, frames } = await p.evaluate((hz) => {
        const { gallery: a, w } = probe()
        const old = w.film.render
        const dt = 1 / hz
        a.switch('sword')
        a.turnaround()
        a.turn = 1.46
        a.dist = 3.76
        a.focus = 0.936
        const h = a.hero,
          root = h.root
        const sel = [
          'Head',
          'TempleR',
          'TempleL',
          'Tail0',
          'Tail1',
          'Tail2',
          'Tail3',
          'RibbonA2',
          'RibbonB2',
          'RibbonA3',
          'RibbonB3',
          'Chest',
          'HandR',
          'FootL',
          'FootR',
          'HandL',
          'Chime',
        ].map((n) => root.getObjectByName(n))
        const names = sel.map((o) => o.name)
        const pos = (o) => o.getWorldPosition(root.position.clone())
        const lag = sel.map((o) => o.quaternion.clone())
        const speeds = sel.map(() => 0)
        const head = sel[0],
          chest = sel[11]
        const forward = root.position.clone()
        const frames = {}
        let low = 0,
          walk = 0,
          sprint = 0,
          turn = 0,
          stopped = 0,
          turns = [],
          turning = false
        let maximumZ = 0,
          minZ = 0,
          maxX = 0,
          closest = 1,
          still = 0,
          bodySpeed = 0,
          deg = 0,
          lastYaw = 0,
          local = 0,
          maxFlip = 0
        let before = null,
          peakTail = 0,
          previousHeadYaw = 0
        let eye = null
        root.traverse((o) => {
          if (o.material?.name === 'Face') eye = o
        })
        const hold = () => sel.flatMap((o) => [...o.position.toArray(), ...o.quaternion.toArray()])
        const n = Math.round(hz * 12.4)
        for (let i = 0; i < n; i++) {
          w.film.render = () => {}
          a.draw(dt)
          const ctl = a.shuttle
          if (
            a.rig.position.distanceTo(ctl.position) > 1e-6 ||
            Math.abs(a.stageCenter.value.y - ctl.position.z) > 1e-6
          )
            throw Error('折返场地偏移 ' + i)
          const speed = ctl.speed
          low = Math.min(low, root.position.y)
          maximumZ = Math.max(maximumZ, root.position.z)
          minZ = Math.min(minZ, root.position.z)
          maxX = Math.max(maxX, Math.abs(root.position.x))
          if (speed > 1.5 && speed < 1.7) walk++
          if (speed > 4.9) sprint++
          if (speed < 0.05) stopped++
          bodySpeed = Math.max(bodySpeed, speed)
          if (Math.abs(ctl.turnAhead) > 0.18) {
            if (!turning) turns.push(i)
            turn++
            turning = true
          } else turning = false
          const curr = forward.set(0, 0, -1).applyQuaternion(head.getWorldQuaternion(head.quaternion.clone()))
          const yaw = Math.atan2(-curr.x, -curr.z)
          const d = yaw - previousHeadYaw
          const prev = lastYaw
          if (i > 4)
            deg = Math.max(deg, (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * hz * 180) / Math.PI)
          previousHeadYaw = yaw
          lastYaw = root.rotation.y
          if (i > 0)
            maxFlip = Math.max(
              maxFlip,
              Math.abs(Math.atan2(Math.sin(lastYaw - prev), Math.cos(lastYaw - prev))) * hz
            )
          for (let j = 0; j < sel.length; j++) {
            const q = sel[j].quaternion
            if (i > 3) speeds[j] = Math.max(speeds[j], (q.angleTo(lag[j]) * hz * 180) / Math.PI)
            lag[j].copy(q)
          }
          const end = chest.worldToLocal(pos(sel[6]))
          const gap = Math.hypot(end.x, end.z)
          closest = Math.min(closest, gap)
          if (before) peakTail = Math.max(peakTail, end.distanceTo(before) * hz)
          before = end
          const sample = Math.floor((i / hz) * 60 + 0.5)
          const pivot = turns.length && turns.length <= 2 && i - turns.at(-1) < 0.56 * hz
          if (hz === 60 && i < 397 && (i % 6 === 0 || (pivot && i % 2 === 0))) {
            old.call(w.film, a.scene, a.cam, a.dist + 0.25, 0, 0, true, 0.35)
            frames[sample] = w.gl.domElement.toDataURL('image/jpeg', 0.94).split(',')[1]
          }
          if (turning && Math.abs(ctl.turnAhead) > 0.87) {
            const left = hold()
            a.paused = true
            for (let m = 0; m < 3; m++) a.draw(1 / 60)
            const right = hold()
            still = Math.max(still, ...right.map((x, j) => Math.abs(x - left[j])))
            a.paused = false
          }
          if (
            !Number.isFinite(
              gap + speed + root.position.x + root.position.z + eye?.morphTargetInfluences?.[0]
            )
          )
            throw Error('invalid frame ' + i)
          local = Math.max(local, eye.morphTargetInfluences[0])
        }
        w.film.render = old
        a.pose = 'charge'
        for (let j = 0; j < 35; j++) {
          w.film.render = () => {}
          a.draw(1 / 60)
        }
        w.film.render = old
        const resolve = eye.morphTargetInfluences[0]
        const round = (n) => Math.round(n * 10000) / 10000
        return {
          frames,
          metrics: {
            hz,
            walk,
            sprint,
            stopped,
            turn,
            turns: turns.map((i) => round(i / hz)),
            bounds: [maxX, minZ, maximumZ].map(round),
            maxSpeed: round(bodySpeed),
            maxBodySpin: round(maxFlip),
            quietDrift: still,
            headYaw: round(deg),
            closestTail: round(closest),
            peakLocalTail: round(peakTail),
            peakResolve: round(local),
            combatResolve: round(resolve),
            rates: Object.fromEntries(names.map((k, i) => [k, round(speeds[i])])),
          },
        }
      }, hz)
      for (const [n, data] of Object.entries(frames))
        fs.writeFileSync(dir + '/at' + n + '.jpg', Buffer.from(data, 'base64'))
      report.push(metrics)
      console.log(JSON.stringify(metrics))
    }
    fs.writeFileSync(dir + '/report.json', JSON.stringify(report, null, 2))
    for (const r of report) {
      assert(r.turns.length >= 3 && r.walk > r.hz && r.sprint > r.hz && r.stopped > 0.57 * r.hz)
      assert(r.bounds[0] < 0.8 && r.bounds[1] > -9 && r.bounds[2] < 1)
      assert(r.quietDrift < 0.0001)
      assert(r.rates.HandL < 500 && r.rates.HandR < 500, '双手在归鞘后发生跳变')
      assert(r.peakResolve < 0.2 && r.combatResolve > 0.81)
    }
    assert.deepEqual(errors, [])
    console.log('PASS head and shuttle')
  } finally {
    await b.close()
  }
}
review().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
